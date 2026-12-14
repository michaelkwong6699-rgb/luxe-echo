import { reindexProducts } from "../src/modules/search/service";
import { db } from "../src/lib/db";

reindexProducts()
  .then((n) => console.log(JSON.stringify({ msg: "search reindex complete", count: n })))
  .catch((err) => {
    // Search falls back to Postgres, so a missing Meilisearch must not fail a deploy.
    console.warn(JSON.stringify({ msg: "search reindex skipped", err: String(err) }));
  })
  .finally(() => db.$disconnect());
