# Scotland Yard

## Run the map preview

Run these commands from the repository root with Node 24 installed.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. The map opens immediately. Select or search for a station to see its direct connections, toggle transport layers, or zoom in and drag to explore.

## Repository layout

- `frontend/` contains the React map preview and TypeScript game query helpers.
- `contracts/` contains the Leo program, tests, and contract tooling.
- `maps/scotland_yard.csv` defines the connections used by both the frontend and the map-root generator. The frontend keeps the station drawing coordinates in `frontend/src/map/stations.ts`.

From `frontend/`, run `npm test` for the query tests and `npm run build` for a type-checked production build. With Leo 4.4.6 installed, run `python3 contracts/scripts/test_gameplay.py` from the repository root for the contract tests, or `python3 contracts/scripts/map_roots.py` to print the map root.
