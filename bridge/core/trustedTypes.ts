export function registerTrustedTypesPolicy(): void {
  try {
    const tt = window.trustedTypes;
    if (!tt || tt.defaultPolicy) return;
    tt.createPolicy('default', {
      createHTML: (input) => input,
      createScript: (input) => input,
      createScriptURL: (input) => input,
    });
  } catch {
    // Policy already exists or is not enforced in this document.
  }
}
