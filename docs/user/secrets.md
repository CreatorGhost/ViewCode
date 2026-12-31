# Secrets

Keep credentials in 1Password or Bitwarden instead of storing raw values in ViewCode, and let agents request one-off secrets in a private card instead of chat history.

> Note: **Settings → Secrets** is in preview and may not appear in every build. In-thread secret request cards from agents work everywhere.

Password managers are added per environment in **Settings → Secrets**: click the **1Password**, **Bitwarden** or **Bitwarden Secrets Manager** tile (or **Add a password manager** once one exists). The next screen lists the commands to run, each with a copy button; then click **Add**. The name is pre-filled and can be changed under **More**. Each manager reads values with its own command-line tool on the **ViewCode server machine**, not on the device you are using.

## Connect 1Password

Install the [1Password CLI](https://developer.1password.com/docs/cli/) (`op`) on the host. Sign in there or configure headless access below. In **Settings → Secrets** click the **1Password** tile and enter the account: the shorthand, ID or sign-in address without `https://` that `op account list` shows. This preview setting may be unavailable in some builds.

Choose that provider in a credential field and enter `op://vault/item/field`. Use item IDs for titles with special characters. Click **Check** to verify: it shows **Found** or the error, never the value. If locked, unlock on the server and refresh the provider. Removing a provider clears references in ViewCode.

## Connect Bitwarden Secrets Manager

Best for a headless server. Install the [Bitwarden Secrets Manager CLI](https://bitwarden.com/help/secrets-manager-cli/) (`bws`) on the server machine, create a machine account with access to your project, and start ViewCode with its access token in `BWS_ACCESS_TOKEN`.

Then open **Settings → Secrets**, click the **Bitwarden Secrets Manager** tile and click **Add**.

References look like `bws://<secret id>`; copy the secret's ID from the Secrets Manager web app or `bws secret list`.

## Connect a Bitwarden vault

Install the [Bitwarden CLI](https://bitwarden.com/help/cli/) (`bw`) on the server machine, sign in, unlock the vault and start ViewCode with the session key in `BW_SESSION`. ViewCode never prompts for your master password; when the vault is locked, references read as unavailable.

Then open **Settings → Secrets**, click the **Bitwarden** tile and click **Add**.

References look like `bw://item/field`. The item is its ID or exact name. The field is `password`, `username`, `totp`, `uri`, `notes`, or the name of a custom field on the item. Item and field names can't start with `-` or contain `/`; use the item's ID instead.

## Use secret references

Credential fields in Settings (provider env vars, source control tokens, usage keys, device host tokens) include a source picker: choose **Value** for a literal value or select a secret provider and paste one of its references.

- An empty reference field shows the format with an example. Click **Check** to verify a reference immediately.
- ViewCode reads secrets on demand (e.g. when starting a provider). If the password manager is locked, unlock it on the server and click **Refresh** in **Settings → Providers**.
- Removing a secret provider clears fields referencing it in ViewCode without touching the password manager.

## Headless 1Password

**Agents can read vaults accessible to the server token.** Grant only necessary vaults. Choose one method in the [server's environment](./background-service.md#configure-the-service-environment). Keep any file that holds the token readable only by you.

- **Service account**. In 1Password → **Developer → Service Accounts** create a read-only account and save the one-time token as `OP_SERVICE_ACCOUNT_TOKEN`. Personal, Private and Employee vaults aren't available.
- **1Password Connect**. Deploy the API and sync containers. Set `OP_CONNECT_HOST` to the reachable HTTPS URL and `OP_CONNECT_TOKEN` to the scoped token. Leave `OP_SERVICE_ACCOUNT_TOKEN` unset. Test `curl -fsS "$OP_CONNECT_HOST/health"`.

Restart the server. Add the provider as above using `my.1password.com` (ignored for token access). In a shell with the same variables, verify a real reference without printing it:

```sh
op read "op://Automation/provider-token/credential" >/dev/null && echo "Secret read"
```

## When an agent asks for a secret

When an agent calls `request_secret`, ViewCode displays a private card in the thread (web, desktop, and mobile) instead of asking you to paste into chat.

- Enter a value (or pick a reference if a secret provider is configured and permitted) and click **Save securely**, or **Decline**.
- Values never appear in conversation history. For ViewCode tools, the secret is passed directly without exposing it to the agent; for shell commands, the card tells you that the value is written to a private temporary file readable by the agent's commands for ~24 hours.

## Pasting API keys

On web and desktop paste one key per line or `NAME=value`. Review every line before sending. Detection can miss keys and older servers paste plain text. `Cmd/Ctrl+Shift+V` bypasses detection.

Choose **Secure key** or **Secure all** to give the agent file references for about 24 hours. Secure them again when switching machines. **Paste as is** puts the key in your message.
