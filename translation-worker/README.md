# Lola translation proxy
Deploy only after obtaining a Microsoft Azure Translator **F0** resource. Do not use a paid SKU. Never commit a key or paste it into index.html. The proxy enables Azure neural translation, word alignment where supported, and dictionary alternatives. The origin allowlist and Cloudflare per-client/global rate limits reduce abuse; Azure F0 monthly quota remains the cost boundary. Rate limits are per Cloudflare location, not exact globally.

1. Create an Azure Translator F0 resource in the Azure portal. Record its region.
2. Deploy this Worker to a **Cloudflare Workers Free** account using Wrangler with this directory as the project root.
3. Set `AZURE_TRANSLATOR_KEY` as an encrypted Worker secret; set `AZURE_TRANSLATOR_REGION` to the Azure resource region if required. Never commit either key or credentials. Use the Cloudflare dashboard secret field or `wrangler secret put AZURE_TRANSLATOR_KEY` locally.
4. Verify live translation by POSTing from the Lola app origin to `https://<worker>.workers.dev/translate`. Ensure F0 is selected, and test unsupported dictionary language pairs, rate limiting and invalid input.
5. Set the public endpoint in Lola's `TRANSLATION_ENDPOINT` constant in index.html after the live test passes. The public endpoint is not a secret; the Azure key belongs exclusively in the Worker.
