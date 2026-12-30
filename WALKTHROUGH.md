# AKIRA walkthrough

A ten-minute tour for a demo. Start both servers as described in the [README](README.md#quick-start).

## 1. The story
Open `http://localhost:5173` and scroll. One stolen key arrives, is inspected, and is detained. The scores shown were recorded from the real engine. At **The record**, edit an entry and watch the signatures stop matching.

## 2. Sign in
Create an account and enter the six-digit code from your email. In development it is also in the backend console. Then scan the QR code with an authenticator app and save the recovery codes. Later sign-ins only need the app. New accounts are developers, and an administrator can change that under **Access**.

## 3. Give a machine its papers
In **Key vault**, choose **Issue key**, name it and grant `payment:initiate`. Tick **Allow attack drills** so you can attack it later. Copy the key now, because it is shown once. Select the row to see its passport.

## 4. Walk it through
Paste the key into **Guardian Eye**. Each step shows a real check: prefix, fingerprint, vault lookup, status.

## 5. Attack it
In **Threat sentinel**, open **Attack drill**, pick the machine (only those issued with drills allowed are listed) and run **Refund hijack**. The request is synthetic, but the scoring and the quarantine are real. Look at the points per signal.

## 6. Release it
Under **Baselines**, an administrator chooses **Release**. Developers can quarantine their own machines but not release them.

## 7. Check the record
Open **Audit ledger**. The server recomputes every signature and checks that no entry is missing from either end. Export it as PDF or JSON.

## 8. See the whole border
**Overview** draws it all: verdicts over time, common signals, working hours, and who holds which scope.

## Questions you may be asked
See [the viva questions](docs/VIVA_QA.md).
