use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use serde::Serialize;
use std::time::Duration;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FirewallStatus {
    pub supported: bool,
    pub ok: bool,
    pub blocked_by_rule: bool,
    pub block_all_inbound: bool,
    pub active_profiles: Vec<String>,
    pub exe_allowed: bool,
    pub port_allowed: bool,
    pub third_party_firewalls: Vec<String>,
    pub error: Option<String>,
}

#[cfg(not(target_os = "windows"))]
impl FirewallStatus {
    fn unsupported() -> Self {
        Self {
            supported: false,
            ok: true,
            blocked_by_rule: false,
            block_all_inbound: false,
            active_profiles: Vec::new(),
            exe_allowed: true,
            port_allowed: true,
            third_party_firewalls: Vec::new(),
            error: None,
        }
    }
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
fn escape_ps_single(value: &str) -> String {
    value.replace('\'', "''")
}

#[cfg(target_os = "windows")]
async fn run_powershell(script: &str, timeout_secs: u64) -> Result<String, String> {
    let utf16: Vec<u8> = script
        .encode_utf16()
        .flat_map(|unit| unit.to_le_bytes())
        .collect();
    let encoded = B64_STD.encode(utf16);

    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        &encoded,
    ]);
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = tokio::time::timeout(Duration::from_secs(timeout_secs), cmd.output())
        .await
        .map_err(|_| "Tiempo de espera agotado al consultar Firewall".to_string())?
        .map_err(|e| format!("Error al ejecutar PowerShell: {e}"))?;

    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).to_string())
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            format!("PowerShell terminó con código {:?}", out.status.code())
        } else {
            stderr
        })
    }
}

#[cfg(target_os = "windows")]
pub async fn inspect_firewall(exe_path: &str, port: u16) -> FirewallStatus {
    let safe_exe = escape_ps_single(exe_path);
    let script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
$exe = '{safe_exe}'
try {{ $exeNorm = [System.IO.Path]::GetFullPath($exe).TrimEnd('\') }} catch {{ $exeNorm = $exe.TrimEnd('\') }}
$targetPort = {port}
$portStr = [string]$targetPort

$rawCats = @(Get-NetConnectionProfile | ForEach-Object {{ $_.NetworkCategory.ToString() }} | Select-Object -Unique)
$activeProfs = @()
foreach ($cat in $rawCats) {{
  if ($cat -eq 'DomainAuthenticated') {{
    $activeProfs += 'Domain'
  }} elseif ($cat) {{
    $activeProfs += $cat
  }}
}}
if ($activeProfs.Count -eq 0) {{
  $activeProfs = @('Public', 'Private')
}} else {{
  $activeProfs = @($activeProfs | Select-Object -Unique)
}}

$fwProfiles = @(Get-NetFirewallProfile)
$enabledProfs = @()
$blockAllInbound = $false
foreach ($p in $activeProfs) {{
  $profObj = $fwProfiles | Where-Object {{ $_.Name.ToString() -eq $p }} | Select-Object -First 1
  if (-not $profObj -or $profObj.Enabled.ToString() -eq 'True') {{
    $enabledProfs += $p
  }}
  if ($profObj -and $profObj.Enabled.ToString() -eq 'True' -and $profObj.AllowInboundRules.ToString() -eq 'False') {{
    $blockAllInbound = $true
  }}
}}

$fwDisabled = ($fwProfiles.Count -gt 0 -and $enabledProfs.Count -eq 0)

function Test-CoversProfile([object]$rule, [string]$profName) {{
  $rp = $rule.Profile.ToString()
  return ($rp -match '\bAny\b') -or ($rp -match ('\b' + [regex]::Escape($profName) + '\b'))
}}

function Test-CoversAnyProfile([object]$rule, [string[]]$profs) {{
  foreach ($p in $profs) {{
    if (Test-CoversProfile $rule $p) {{ return $true }}
  }}
  return $false
}}

function Test-ExeMatches([object]$af, [string]$targetNorm) {{
  if (-not $af) {{ return $false }}
  $raw = [string]$af.Program
  if (-not $raw -or $raw -eq 'Any') {{ return $false }}
  $exp = [System.Environment]::ExpandEnvironmentVariables($raw)
  try {{ $exp = [System.IO.Path]::GetFullPath($exp) }} catch {{}}
  return ($exp.TrimEnd('\') -ieq $targetNorm)
}}

function Test-PortSpecMatches([object]$localPortProp, [int]$portNum, [string]$exactStr) {{
  foreach ($entry in @($localPortProp)) {{
    $s = [string]$entry
    if ($s -eq $exactStr) {{ return $true }}
    if ($s -match '^(\d+)-(\d+)$') {{
      $lo = [int]$Matches[1]
      $hi = [int]$Matches[2]
      if ($portNum -ge $lo -and $portNum -le $hi) {{ return $true }}
    }}
  }}
  return $false
}}

$candidateRules = @()
$candidateRules += @(Get-NetFirewallRule -DisplayName 'Acustika*' | Where-Object {{
  $_.Enabled.ToString() -eq 'True' -and $_.Direction.ToString() -eq 'Inbound' -and $_.Action.ToString() -eq 'Allow'
}})
$candidateRules += @(Get-NetFirewallRule -DisplayName 'acustika.exe' | Where-Object {{
  $_.Enabled.ToString() -eq 'True' -and $_.Direction.ToString() -eq 'Inbound' -and $_.Action.ToString() -eq 'Allow'
}})

$exeAllowRules = @()
$portAllowRules = @()

foreach ($r in $candidateRules) {{
  $af = $r | Get-NetFirewallApplicationFilter | Select-Object -First 1
  $pf = $r | Get-NetFirewallPortFilter | Select-Object -First 1
  $proto = if ($pf) {{ [string]$pf.Protocol }} else {{ 'Any' }}
  $protoOk = ($proto -ieq 'TCP' -or $proto -ieq 'Any')
  if (-not $protoOk) {{ continue }}

  $progStr = if ($af) {{ [string]$af.Program }} else {{ 'Any' }}
  $exeHit = Test-ExeMatches $af $exeNorm
  $portHit = $pf -and (Test-PortSpecMatches $pf.LocalPort $targetPort $portStr)
  $anyPort = (-not $pf) -or (@($pf.LocalPort) -contains 'Any')

  if ($exeHit -and ($anyPort -or $portHit)) {{
    $exeAllowRules += $r
  }}
  if ($portHit -and ($progStr -eq 'Any' -or $exeHit)) {{
    $portAllowRules += $r
  }}
}}

$blockedByRule = $false
$blockRules = @(Get-NetFirewallRule -Enabled True -Direction Inbound -Action Block)
foreach ($r in $blockRules) {{
  if (-not (Test-CoversAnyProfile $r $enabledProfs)) {{ continue }}
  $af = $r | Get-NetFirewallApplicationFilter | Select-Object -First 1
  $pf = $r | Get-NetFirewallPortFilter | Select-Object -First 1
  $proto = if ($pf) {{ [string]$pf.Protocol }} else {{ 'Any' }}
  if (-not ($proto -ieq 'TCP' -or $proto -ieq 'Any')) {{ continue }}

  $progStr = if ($af) {{ [string]$af.Program }} else {{ 'Any' }}
  $exeHit = Test-ExeMatches $af $exeNorm
  $portHit = $pf -and (Test-PortSpecMatches $pf.LocalPort $targetPort $portStr)
  $anyPort = (-not $pf) -or (@($pf.LocalPort) -contains 'Any')

  if (($exeHit -and ($anyPort -or $portHit)) -or ($progStr -eq 'Any' -and $portHit)) {{
    $blockedByRule = $true
    break
  }}
}}

$exeAllowed = $fwDisabled
if (-not $fwDisabled -and $enabledProfs.Count -gt 0) {{
  $exeAllowed = $true
  foreach ($p in $enabledProfs) {{
    $match = @($exeAllowRules | Where-Object {{ Test-CoversProfile $_ $p }})
    if ($match.Count -eq 0) {{ $exeAllowed = $false; break }}
  }}
}}

$portAllowed = $fwDisabled
if (-not $fwDisabled -and $enabledProfs.Count -gt 0) {{
  $portAllowed = $true
  foreach ($p in $enabledProfs) {{
    $match = @($portAllowRules | Where-Object {{ Test-CoversProfile $_ $p }})
    if ($match.Count -eq 0) {{ $portAllowed = $false; break }}
  }}
}}

$thirdParty = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct | Where-Object {{
  $_.displayName -and ((-not $_.productState) -or (([int]$_.productState -band 0x1000) -ne 0))
}} | ForEach-Object {{ [string]$_.displayName }} | Select-Object -Unique)

$ok = $fwDisabled -or ((-not $blockAllInbound) -and (-not $blockedByRule) -and ($exeAllowed -or $portAllowed))

[PSCustomObject]@{{
  ok = [bool]$ok
  blockedByRule = [bool]$blockedByRule
  blockAllInbound = [bool]$blockAllInbound
  activeProfiles = @($activeProfs)
  exeAllowed = [bool]$exeAllowed
  portAllowed = [bool]$portAllowed
  thirdPartyFirewalls = @($thirdParty)
}} | ConvertTo-Json -Compress
"#
    );

    match run_powershell(&script, 10).await {
        Ok(stdout) => {
            #[derive(serde::Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct RawInspect {
                ok: bool,
                blocked_by_rule: bool,
                block_all_inbound: bool,
                active_profiles: Option<Vec<String>>,
                exe_allowed: bool,
                port_allowed: bool,
                third_party_firewalls: Option<Vec<String>>,
            }

            match serde_json::from_str::<RawInspect>(stdout.trim()) {
                Ok(parsed) => FirewallStatus {
                    supported: true,
                    ok: parsed.ok,
                    blocked_by_rule: parsed.blocked_by_rule,
                    block_all_inbound: parsed.block_all_inbound,
                    active_profiles: parsed
                        .active_profiles
                        .unwrap_or_else(|| vec!["Public".into()]),
                    exe_allowed: parsed.exe_allowed,
                    port_allowed: parsed.port_allowed,
                    third_party_firewalls: parsed.third_party_firewalls.unwrap_or_default(),
                    error: None,
                },
                Err(e) => FirewallStatus {
                    supported: true,
                    ok: false,
                    blocked_by_rule: false,
                    block_all_inbound: false,
                    active_profiles: vec!["Public".into()],
                    exe_allowed: false,
                    port_allowed: false,
                    third_party_firewalls: Vec::new(),
                    error: Some(format!("Respuesta inválida de Firewall: {e}")),
                },
            }
        }
        Err(err) => FirewallStatus {
            supported: true,
            ok: false,
            blocked_by_rule: false,
            block_all_inbound: false,
            active_profiles: vec!["Public".into()],
            exe_allowed: false,
            port_allowed: false,
            third_party_firewalls: Vec::new(),
            error: Some(err),
        },
    }
}

#[cfg(target_os = "windows")]
pub async fn authorize_firewall(exe_path: &str, port: u16) -> FirewallStatus {
    let safe_exe = escape_ps_single(exe_path);
    let extra_port = if !(26540..=26551).contains(&port) {
        format!(
            "& $netsh advfirewall firewall delete rule name=\"Acustika Remote (Port {port})\" | Out-Null\n& $netsh advfirewall firewall add rule name=\"Acustika Remote (Port {port})\" dir=in action=allow protocol=TCP localport={port} enable=yes profile=any description=\"Allow Acustika Custom Port\" | Out-Null\n"
        )
    } else {
        String::new()
    };

    let elevated_script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
$netsh = Join-Path $env:SystemRoot 'System32\netsh.exe'
$exe = '{safe_exe}'

& $netsh advfirewall firewall delete rule name="Acustika Remote (App)" | Out-Null
& $netsh advfirewall firewall delete rule name="Acustika Remote (Ports 26540-26551)" | Out-Null
& $netsh advfirewall firewall delete rule name=all dir=in program="$exe" | Out-Null
& $netsh advfirewall firewall delete rule name=all dir=in protocol=tcp localport=26540-26551 | Out-Null

& $netsh advfirewall firewall add rule name="Acustika Remote (App)" dir=in action=allow program="$exe" enable=yes profile=any description="Allow Acustika Mobile Remote" | Out-Null
if ($LASTEXITCODE -ne 0) {{
  New-NetFirewallRule -DisplayName 'Acustika Remote (App)' -Direction Inbound -Action Allow -Program $exe -Profile Any -Enabled True | Out-Null
}}

& $netsh advfirewall firewall add rule name="Acustika Remote (Ports 26540-26551)" dir=in action=allow protocol=TCP localport=26540-26551 enable=yes profile=any description="Allow Acustika Mobile Remote HTTP and WebSocket" | Out-Null
if ($LASTEXITCODE -ne 0) {{
  New-NetFirewallRule -DisplayName 'Acustika Remote (Ports 26540-26551)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort '26540-26551' -Profile Any -Enabled True | Out-Null
}}
{extra_port}
"#
    );

    let utf16: Vec<u8> = elevated_script
        .encode_utf16()
        .flat_map(|unit| unit.to_le_bytes())
        .collect();
    let elevated_b64 = B64_STD.encode(utf16);

    let launcher_script = format!(
        r#"
$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$p = Start-Process -FilePath $psExe -ArgumentList @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', '{elevated_b64}') -Verb RunAs -PassThru -Wait
exit $p.ExitCode
"#
    );

    let uac_err = run_powershell(&launcher_script, 45).await.err();

    let mut fresh = inspect_firewall(exe_path, port).await;
    if !fresh.ok && fresh.error.is_none() {
        fresh.error = uac_err;
    }
    fresh
}

#[cfg(not(target_os = "windows"))]
pub async fn inspect_firewall(_exe_path: &str, _port: u16) -> FirewallStatus {
    FirewallStatus::unsupported()
}

#[cfg(not(target_os = "windows"))]
pub async fn authorize_firewall(_exe_path: &str, _port: u16) -> FirewallStatus {
    FirewallStatus::unsupported()
}
