/** Mirrors the server's password policy so people see the rules before they submit. */
export const PASSWORD_RULES = [
  ["8 characters", (p) => p.length >= 8],
  ["Uppercase", (p) => /[A-Z]/.test(p)],
  ["Lowercase", (p) => /[a-z]/.test(p)],
  ["Number", (p) => /[0-9]/.test(p)],
  ["Symbol", (p) => /[!@#$%^&*_\-.]/.test(p)],
];
export const isStrong = (p) => PASSWORD_RULES.every(([, test]) => test(p));
