# Repeatable Promo Capture (`WEB-02`, `WEB-05`)

Captures an authentic two-browser multiplayer session using disposable test players (`Mila` and `Leo`), zero personal data, and zero live credentials.

```bash
npm run build
python3 scripts/promo/capture.py
bash scripts/promo/render.sh
```

Outputs stay in `scripts/promo/out/` (untracked) so no large video binaries bloat the application repository.
