# Write Studio vendored dependencies

- KaTeX 0.16.22: `katex.min.js`, `katex.min.css`, `fonts/`. MIT license: `katex-LICENSE.txt`. Files are pinned copies of the published npm distribution, downloaded from jsDelivr over verified HTTPS.
- Mermaid 12.4.1: `mermaid.min.js`. MIT license: `mermaid-LICENSE.txt`. Pinned npm distribution (`dist/mermaid.min.js`). Configured with strict security and SVG text labels (root `htmlLabels: false`), because sanitizing removes HTML labels.
- DOMPurify 3.5.2: `purify.min.js`. Apache-2.0/MPL-2.0 license: `purify-LICENSE.txt`. Pinned npm distribution.
- Versions of KaTeX, Mermaid and DOMPurify are declared in `ci/vendor/package.json`; `scripts/vendor_audit.py` compares the served files with those packages and checks known vulnerabilities.
- `block-engine.js` retains its existing bundled libraries and licenses. The application adapter now exposes the bundled `Node` and `Extension` constructors and accepts optional additional extensions in `create()`. No editor package implementation was changed. Preserve these three adapter hooks when rebuilding/upgrading the bundle; custom blocks live in `../block-ui.js` and `../block-widgets.js`.
