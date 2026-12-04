# Scotland Yard game queries

Import the TypeScript reader directly in the frontend. It uses browser `fetch` and defaults to `scotlandyard.aleo` on testnet. To use a devnode, pass an `endpoint` including the network path, such as `http://localhost:3030/testnet`.

```ts
import { createGameQueries } from './src/aleo/games'

const api = createGameQueries()
const game = await api.getGame('42')
const archive = await api.getGamesPage({ limit: 8 })
const lobby = await api.getActiveGames(walletAddress, { limit: 8 })
```

- `getGame` returns the public board or `null` for a missing ID. Its `plaintext` field can be passed as the public Game argument to either move transition.
- `getGamesPage` returns games newest first. Pass `nextBefore` as `before` to read the next page. `nextGameId()` reads the counter used by `create_game`.
- `getActiveGames` returns `{ game, yourTurn }` entries for either role, the active count, and `nextOffset`. Pass that offset to read the next page. Refresh from offset zero after a game ends because the contract moves the last active entry into the vacated slot.
- IDs, counts, and cursors are decimal strings. A null cursor marks the last page. Page sizes are 1–20. All methods accept an optional `AbortSignal`, passed in the options object for paged queries.

`creationPreview(signal?)` reads the atomic `creation_preview__` storage value and checks the published map root against the London CSV. It returns `{ id, starts, detectives }`. Publishing a map initializes the preview. Each successful creation advances it in the same transaction as the game counter.

New games appear in both players’ lobbies on creation. When upgrading an existing deployment, call `index_active_game(game_id)` once per previously active game. Repeating the call is safe.

Run the query tests with `node --test frontend/tests/games.test.mjs` from the repository root using Node 24.

## Board artwork

The 199 station positions follow the numbered London board. Each key in `src/map/routeBends.json` identifies the two CSV endpoints and one transport bit. Its points describe bends and pass-through locations in board coordinates. Boarding and direct connections are determined by the CSV. Taxi and bus paths also define the road casings so the routes stay aligned with the streets at every zoom level.

The numbered plate is yellow for taxi or pink at an Underground interchange. A teal cap marks a bus stop and a blue lower tab with a white wave marks a ferry landing. Layer switches filter the lines while the badge continues to show every service at the stop.

Station measurements come from [frog32 and Alex Elvers](https://github.com/AlexElvers/scotland-yard-data). The street atlas was redrawn using the [London board reference](https://github.com/frog32/scotland-yard/blob/master/gui/london.jpg).
