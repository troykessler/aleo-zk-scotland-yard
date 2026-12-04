# Scotland Yard

## Create a game on Aleo testnet

Run these commands from the repository root with Node 24 installed.

```sh
cd frontend
npm ci
npm run dev
```

Open the Vite URL and click **Connect Shield**. Both development and production use `scotlandyard.aleo` on public testnet by default. The frontend uses the published London map at ID `0u64` for game creation.

Choose Mr. X’s secret starting station, enter the other player’s Aleo address, and click **Create game**. Shield requests a separate approval for this transaction. The board checks the next game ID again before sending it. The detective player controls all four detectives.

## Test with a local ledger

Start the local ledger from the repository root with Leo 4.4.6 and npm installed.

```sh
python3 contracts/scripts/local_node.py --test
```

This deploys a temporary copy with Leo’s public dev account as map owner, publishes the London map, and exercises game creation. Keep the process running. In `frontend/`, run `VITE_ALEO_ENDPOINT=http://127.0.0.1:3030/testnet npm run dev` to use that ledger. **Create on localhost** supplies the direct Leo command for your selection.

## Repository layout

- `frontend/` contains the React setup board, Shield integration and TypeScript game query helpers.
- `contracts/` contains the Leo program, tests, and contract tooling.
- `maps/scotland_yard.csv` defines the connections used by both the frontend and the map-root generator. The frontend keeps the station drawing coordinates in `frontend/src/map/stations.ts`.

From `frontend/`, run `npm test` for the query tests and `npm run build` for a type-checked production build. With Leo 4.4.6 installed, run `python3 contracts/scripts/test_gameplay.py` from the repository root for the contract tests, or `python3 contracts/scripts/map_roots.py` to print the map root.
