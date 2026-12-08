# Updating

## For churches using the kit: getting improvements later

Your settings live in `church.config.json` (plus your Firebase database), separate from the app code, so you can take new versions of the code without losing them.

The easy way is to ask Claude:

> Pull the latest changes from Keystone-Church/church-serve-kit into my copy, keep my church.config.json, then run node setup/apply.mjs and deploy.

By hand, with git:

```
git remote add upstream https://github.com/Keystone-Church/church-serve-kit.git   # once
git fetch upstream
git merge upstream/main
node setup/apply.mjs
cd serve && npx firebase-tools deploy
```

If git reports a conflict in `church.config.json`, keep your version. If it reports one in `setup/applied.json`, keep yours too.

Your customized Stage Help pages are yours. If the kit's Stage Help changes, compare by hand or ask Claude to bring over only the improvements.

## For maintainers: sending changes from Keystone's own copy into the kit

Keystone runs its own private copy (`Keystone-Church/keystone-serve`). When a feature there is ready to share:

1. Copy the changed code into this kit.
2. Replace anything Keystone-specific (names, team ids, room names like Kubbies, colors, web addresses) with values from `window.CHURCH` (in the app) or `church.config.json` (in `setup/apply.mjs`).
3. If you changed `serve/source/*.js`, run `npm install` and `npm run build` in `serve/`.
4. Run `node setup/apply.mjs` with the kit's sample `church.config.json`, and check that nothing says "Keystone":
   `git grep -i -E "keystone|kubbies" -- serve stage-help receipt-inbox` should print nothing.
5. Commit and push. Churches pick it up the next time they update.
