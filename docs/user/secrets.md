# Secrets

Keep credentials in 1Password or Bitwarden instead of storing raw values in ViewCode, and let agents request one-off secrets in a private card instead of chat history.

> Note: **Settings → Secrets** is in preview and may not appear in every build. In-thread secret request cards from agents work everywhere.

Secret providers are configured per environment in **Settings → Secrets → Add provider**. Each one reads values with its own command-line tool on the **ViewCode server machine**, not on the device you are using.

## Connect 1Password

Install and sign in to the [1Password CLI](https://developer.1password.com/docs/cli/) (`op`) on the server machine. On headless or remote servers, use a [1Password service account](./secrets-1password-service-account.md) or [1Password Connect](./secrets-1password-connect.md) so `op` doesn't wait for desktop approval.

1. Open **Settings → Secrets → Add provider** and choose **1Password**.
2. Enter a name and the 1Password account shorthand, sign-in address (without `https://`), or ID from `op account list`.

References look like `op://vault/item/field`.

## Connect Bitwarden Secrets Manager

Best for a headless server. Install the [Bitwarden Secrets Manager CLI](https://bitwarden.com/help/secrets-manager-cli/) (`bws`) on the server machine, create a machine account with access to your project, and start ViewCode with its access token in `BWS_ACCESS_TOKEN`.

1. Open **Settings → Secrets → Add provider** and choose **Bitwarden Secrets Manager**.
2. Enter a name.

References look like `bws://<secret id>`; copy the secret's ID from the Secrets Manager web app or `bws secret list`.

## Connect a Bitwarden vault

Install the [Bitwarden CLI](https://bitwarden.com/help/cli/) (`bw`) on the server machine, sign in, unlock the vault and start ViewCode with the session key in `BW_SESSION`. ViewCode never prompts for your master password; when the vault is locked, references read as unavailable.

1. Open **Settings → Secrets → Add provider** and choose **Bitwarden**.
2. Enter a name.

References look like `bw://item/field`. The item is its ID or exact name. The field is `password`, `username`, `totp`, `uri`, `notes`, or the name of a custom field on the item. Item and field names can't start with `-` or contain `/`; use the item's ID instead.

## Use secret references

Credential fields in Settings (provider env vars, source control tokens, usage keys, device host tokens) include a source picker: choose **Value** for a literal value or select a secret provider and paste one of its references.

- Click the check button to verify a reference immediately.
- ViewCode reads secrets on demand (e.g. when starting a provider). If the password manager is locked, unlock it on the server and click **Refresh** in **Settings → Providers**.
- Removing a secret provider clears fields referencing it in ViewCode without touching the password manager.

## When an agent asks for a secret

When an agent calls `request_secret`, ViewCode displays a private card in the thread (web, desktop, and mobile) instead of asking you to paste into chat.

- Enter a value (or pick a reference if a secret provider is configured and permitted) and click **Save securely**, or **Decline**.
- Values never appear in conversation history. For ViewCode tools, the secret is passed directly without exposing it to the agent; for shell commands, the card tells you that the value is written to a private temporary file readable by the agent's commands for ~24 hours.
