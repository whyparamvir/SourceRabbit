# SourceRabbit contributor rules

Read PRODUCT-PLAN.md. Keep the fictional PS03 case separate from live discovery. No silent uploads or provider fallback.

Pass these privacy restrictions explicitly to each delegated agent. Use only synthetic or public fixtures and named project files. Do not access vaults, credentials, environment values, private records, user uploads, logs or databases. Do not send project data outside the workspace or onward to other agents. If sensitive data appears, stop and report only the category.

Never put secrets or private information in prompts, source files, command arguments, browser code, logs, analytics, screenshots, commits, tickets or demos. Keep runtime records outside the checkout. Use dummy values in tests. Only server-side runtime adapters may load the required provider credential. Keep secrets scoped to the intended service.

Before sharing, inspect the exact files and run a redacted secret scan. Block release on findings. Test with synthetic markers for leaks into network requests, error paths, caches, exports and other sessions. Respect user authorization before external publication.
