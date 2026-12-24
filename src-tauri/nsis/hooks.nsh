!include "x64.nsh"

!macro NSIS_HOOK_POSTINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
  ${EndIf}

  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Acustika Remote (App)"`
  Pop $0
  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Acustika Remote (Ports 26540-26551)"`
  Pop $0
  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name=all dir=in program="$INSTDIR\Acustika.exe"`
  Pop $0
  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name=all dir=in protocol=tcp localport=26540-26551`
  Pop $0

  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Acustika Remote (App)" dir=in action=allow program="$INSTDIR\Acustika.exe" enable=yes profile=any description="Allow Acustika Mobile Remote"`
  Pop $0
  ${If} $0 != 0
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "New-NetFirewallRule -DisplayName 'Acustika Remote (App)' -Direction Inbound -Action Allow -Program '$INSTDIR\Acustika.exe' -Profile Any -Enabled True"`
    Pop $0
  ${EndIf}

  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall add rule name="Acustika Remote (Ports 26540-26551)" dir=in action=allow protocol=TCP localport=26540-26551 enable=yes profile=any description="Allow Acustika Mobile Remote HTTP and WebSocket"`
  Pop $0
  ${If} $0 != 0
    nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "New-NetFirewallRule -DisplayName 'Acustika Remote (Ports 26540-26551)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort '26540-26551' -Profile Any -Enabled True"`
    Pop $0
  ${EndIf}

  ${If} ${RunningX64}
    ${EnableX64FSRedirection}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} ${RunningX64}
    ${DisableX64FSRedirection}
  ${EndIf}

  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Acustika Remote (App)"`
  Pop $0
  nsExec::Exec `"$SYSDIR\netsh.exe" advfirewall firewall delete rule name="Acustika Remote (Ports 26540-26551)"`
  Pop $0

  ${If} ${RunningX64}
    ${EnableX64FSRedirection}
  ${EndIf}
!macroend
