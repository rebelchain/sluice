# Demo script (2 to 2.5 minutes)

A recording script for the live site, https://sluice-fawn.vercel.app. Each step has what to click and what to say.

## Before recording

1. Use a 1440x900 window.
2. Open https://sluice-fawn.vercel.app/stats. It should show `Reserves Verified` and `Missing` `0.00 mockUSDY`.
3. Open https://sluice-fawn.vercel.app/app. `Open now` should be at least `(1)`, and `Vault` should hold at least `2.00`.
4. If either check fails, open https://sluice-fawn.vercel.app/judge, select **Issuer pulls back**, click **Run on Testnet**, then **Next: lock the vault**, then **Next: cover and reopen**. Check again.

The order below runs stages 02, 03 and 04 before stage 01 on purpose. Stage 01 sells the open order. If that empties the vault, stage 02 has to open a new order first, and its on-screen text then says the issuer took `0.00`.

Stage waits are real Testnet confirmations. If you cut or speed them up, label the speed on screen.

## 1. The problem (`/`, 0:00 to 0:30)

1. Start at the top of the home page.
   - Say: "Sluice lets holders of tokenized Treasuries sell for USDC at any hour, instead of waiting for a bank wire."
2. Scroll to **How it works** and let the animation play.
   - Say: "The seller locks the tokens. The price drops until a buyer takes it. The USDC goes straight to the seller."
3. Scroll to **Why not a DEX**, card **Cost to exit 100,000 USDY**.
   - Say: "On a thin pool, our measured quote for this exit lost 11,862 dollars. The auction starts at a cost of 578 dollars."

## 2. The exit desk (`/app`, 0:30 to 0:55)

1. Scroll up and click **Exit desk** in the navigation bar.
   - Say: "This is an open order on Stellar Testnet. The discount grows until someone buys, and stops at 8 percent."
2. Point at **Pay now**, the price curve, and **Two price sources** with `In agreement`.
   - Say: "Two price sources, Reflector and Chainlink, must agree. This Testnet feed is USDC to dollar."

## 3. Break the vault (`/judge`, 0:55 to 1:45)

1. Click **Try the live demo** under the order.
   - Say: "No wallet needed. The project's own Testnet accounts sign these real transactions."
2. Select **Issuer pulls back** and click **Run on Testnet**.
   - Say: "The issuer takes 2 tokens straight out of the vault. No Sluice function was called, and the vault is now short."
3. Click **Next: lock the vault**.
   - Say: "Trades are already rejected while the vault is short. Anyone can now call one function to freeze the protocol."
4. Click **Next: cover and reopen**.
   - Say: "It reopens only when the vault holds everything it owes again."
5. Click **Open in explorer** on a result, then return to the tab.
   - Say: "Every step has a transaction you can check."

## 4. The sale and the reserves (1:45 to 2:20)

1. Select **Instant exit** and click **Run on Testnet**.
   - Say: "Now the sale. The buyer pays and receives the tokens in one transaction."
2. Click **Reserves** in the navigation bar.
   - Say: "Anyone can compare what the vault holds with what it owes."
3. Scroll to **Sluice contracts** and **Tokens and price feeds it uses**.
   - Say: "We wrote two contracts. They use our test token, Testnet USDC and two price feeds. This is Testnet, and the code is not externally audited."
