# Subgraph Comparison Tool

This Deno script compares results from two GraphQL APIs:
- Goldsky API
- TheGraph API

It iterates through paginated results, comparing the `retires` data from both APIs.

## Usage

Run the comparison script:

```bash
deno run --allow-net --allow-env compare.ts
```

Or use the task:

```bash
deno task start
```

## How it works

1. Starts with the first batch (no timestamp filter)
2. For each iteration:
   - Queries both APIs with the same parameters (first=1000, ordered by timestamp descending)
   - Uses `timestamp_lt` filter to paginate backwards in time (starting from iteration 2)
   - Compares the results
   - Shows differences (hashes only in one API vs both)
   - Uses the oldest timestamp from the current batch as the filter for the next batch
3. Stops after 100 iterations (equivalent to processing ~100,000 records) or when both APIs return empty results

**Note:** This uses timestamp-based pagination instead of `skip` because TheGraph API has a limit of 5000 for the `skip` parameter.

## Output

The script outputs:
- Number of retires from each API
- Number of matching hashes
- Hashes that only exist in one API
- Whether results match perfectly

