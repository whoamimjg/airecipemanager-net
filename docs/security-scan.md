# Security scan maintenance

The public GitHub Actions job emits counts only. Run the same CLI scan locally to
review detailed results; do not copy potentially sensitive scan details into
public CI output. Findings remain blocking.

```sh
semgrep scan --config p/default --config p/security-audit --metrics=off --timeout 30 --error
```

## Reviewed exceptions

The inline, rule-specific exceptions in the code are limited to:

- Sitemap: the legacy Supabase JWT is a public **anon** client key. The API uses
  the anonymous role and published-content queries, not a service-role key.
  Row-level security must remain enforced. Never suppress the rule for a
  privileged key.
- HTML canonical tags: these are SEO metadata, not scripts, styles, or other
  subresources. Subresource integrity is not applicable; retain absolute URLs.
- Nutrition: the regular expression is constructed solely from keys of a
  fixed local unit conversion table. External text is the subject, never the
  pattern. Revisit if the table becomes configurable.
- Newsletter: the HTML fragment is produced by the allowlist sanitizer in
  `email-html.ts` in every call path. Keep its tests and sanitization intact.
  Never interpolate raw user-authored HTML in its place.
- Welcome email: the onboarding step text is built from a fixed local list
  and escaped before interpolation. User display names are separately escaped.

The billing plan matcher now uses literal patterns, and pricing metadata uses
an explicit leading currency-symbol removal. Neither needs an exception.

## Supply-chain and development safeguards

GitHub Actions are pinned to verified full commit IDs. Review new versions
before changing pins. Dependabot waits seven days for routine new version
releases; security updates are not delayed by this cooldown.

Run the Vite development server only on loopback until the dependency audit
and compatible toolchain upgrade are complete. The production build is
unaffected. Do not expose the development server to untrusted networks.

Semgrep is static analysis, not a replacement for dependency advisory checks,
authorization tests, or review of externally exposed configuration.
