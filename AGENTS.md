<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep property UI authorization in browser-safe property-access helpers and recheck authenticated ownership before mutations; these checks supplement, never replace, separately reviewed VPS database authorization.
- Treat private_property metadata as distinct from private_ocr and deny unclassified collaborator private photos; storage signing must preserve path-to-URL alignment and use session-scoped caches to prevent cross-account photo leakage.
- Keep OCR inference in the server-only gateway module and expose only the fixed property-extraction contract; the form and bulk worker use the same authenticated route so managed AI credentials never reach VPS clients or browsers.
- Authenticate OCR proxy requests before reading their bodies or querying model availability; serialize only allowlisted errors and validated output to avoid leaking images, secrets, or provider diagnostics.
