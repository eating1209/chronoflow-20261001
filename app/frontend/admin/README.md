# Admin Web

React + Vite management console. Set `VITE_API_URL` in `.env`, then run `npm install` and `npm run dev`.

An individual administrator must first be provisioned on the backend using `python create_admin.py USERNAME --role operator` (or `viewer`). The password is entered interactively. Viewer accounts can read data; operator accounts can also modify it. The browser keeps the short-lived access token in session storage. Provision and revoke accounts through trusted operational access; never expose the provisioning command publicly.
