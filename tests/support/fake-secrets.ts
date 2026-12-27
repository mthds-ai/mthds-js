/**
 * Key-shaped strings for the suites of the secret file rule, assembled at run time so that no
 * literal in the repository looks like a key to a scanner reading it, a push protection among
 * them. None is a real key: each is a provider's prefix followed by one repeated character.
 */

/**
 * A PEM block of the given label, such as `RSA PRIVATE KEY` or `CERTIFICATE`, its body two lines
 * of one repeated Base64 character as long as a real key's lines, and with `encrypted` the
 * `Proc-Type` and `DEK-Info` headers of an encrypted legacy key before it.
 */
export function pemBlock(label: string, options: { encrypted?: boolean } = {}): string {
  const headers = options.encrypted
    ? [["Proc-Type: 4", "ENCRYPTED"].join(","), `DEK-Info: AES-128-CBC,${"0".repeat(32)}`, ""]
    : [];
  const body = ["M".repeat(64), "Q".repeat(40)];
  return [["-----BEGIN ", label, "-----"].join(""), ...headers, ...body, `-----END ${label}-----`]
    .join("\n")
    .concat("\n");
}

export const fake = {
  pem: pemBlock(["RSA", "PRIVATE KEY"].join(" ")),
  openssh: pemBlock(["OPENSSH", "PRIVATE KEY"].join(" ")),
  aws: ["AKIA", "Z".repeat(16)].join(""),
  github: ["ghp_", "a".repeat(36)].join(""),
  githubFineGrained: ["github_pat_", "g".repeat(30)].join(""),
  gitlab: ["glpat-", "h".repeat(20)].join(""),
  slack: ["xoxb-", "1234567890-abcdef"].join(""),
  stripe: ["sk_live_", "x".repeat(24)].join(""),
  google: ["AIza", "B".repeat(35)].join(""),
  anthropic: ["sk-ant-", "api03-", "c".repeat(40)].join(""),
  openai: ["sk-proj-", "d".repeat(40)].join(""),
  openaiStyle: ["sk-", "i".repeat(40)].join(""),
  huggingface: ["hf_", "e".repeat(34)].join(""),
  npm: ["npm_", "j".repeat(36)].join(""),
  runner: ["plx_sk_", "f".repeat(32)].join(""),
};

/**
 * A Google service-account key file as the cloud console exports it, its private key a PEM block
 * escaped into a JSON string, as the export writes it.
 */
export function serviceAccountJson(): string {
  return JSON.stringify(
    {
      type: ["service", "account"].join("_"),
      project_id: "example-project",
      private_key_id: "0".repeat(40),
      private_key: pemBlock(["PRIVATE", "KEY"].join(" ")),
      client_email: "test@example-project.iam.gserviceaccount.com",
    },
    null,
    2,
  );
}
