interface Retire {
  hash: string;
  timestamp: string;
}

interface GraphQLResponse {
  data?: {
    retires: Retire[];
  };
  errors?: Array<{ message: string }>;
}

// Goldsky API configuration
const GOLDSKY_URL = "https://api.goldsky.com/api/public/project_cmgzise2h00195np2gbp35g3d/subgraphs/polygon-digital-carbon/1.7.3/gn";
const GOLDSKY_HEADERS = {
  "accept": "application/json, multipart/mixed",
  "content-type": "application/json",
};

// TheGraph API configuration
const THEGRAPH_URL = "https://api.studio.thegraph.com/query/78559/polygon-digital-carbon/version/latest";
const THEGRAPH_HEADERS = {
  "accept": "application/graphql-response+json, application/json, multipart/mixed",
  "content-type": "application/json",
};

async function queryGoldsky(timestampFilter?: string): Promise<GraphQLResponse> {
  const whereClause = timestampFilter 
    ? `, where: { timestamp_lt: "${timestampFilter}" }`
    : "";
  
  const query = {
    query: `{
      retires(orderBy: timestamp, orderDirection: desc, first: 1000${whereClause}) {
        hash
        timestamp
      }
    }`
  };

  try {
    const response = await fetch(GOLDSKY_URL, {
      method: "POST",
      headers: GOLDSKY_HEADERS,
      body: JSON.stringify(query),
    });

    if (!response.ok) {
      throw new Error(`Goldsky API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error(`Error querying Goldsky (timestampFilter=${timestampFilter || "none"}):`, error);
    throw error;
  }
}

async function queryTheGraph(timestampFilter?: string): Promise<GraphQLResponse> {
  const whereClause = timestampFilter 
    ? `, where: { timestamp_lt: "${timestampFilter}" }`
    : "";
  
  const query = {
    query: `{
      retires(orderBy: timestamp, orderDirection: desc, first: 1000${whereClause}) {
        hash
        timestamp
      }
    }`,
    extensions: {}
  };

  try {
    const response = await fetch(THEGRAPH_URL, {
      method: "POST",
      headers: THEGRAPH_HEADERS,
      body: JSON.stringify(query),
    });

    if (!response.ok) {
      throw new Error(`TheGraph API error: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error(`Error querying TheGraph (timestampFilter=${timestampFilter || "none"}):`, error);
    throw error;
  }
}

function formatTimestamp(timestamp: string): string {
  const ts = parseInt(timestamp);
  if (isNaN(ts)) return timestamp;
  const date = new Date(ts * 1000); // Convert Unix timestamp to milliseconds
  return date.toISOString();
}

interface Mismatch {
  hash: string;
  timestamp: string;
  source: "goldsky" | "thegraph";
}

interface CompareResult {
  oldestTimestamp: string | null;
  mismatches: Mismatch[];
}

function compareResults(
  goldskyResult: GraphQLResponse, 
  thegraphResult: GraphQLResponse, 
  iteration: number,
  lastTimestamp?: string
): CompareResult {
  console.log(`\n=== Comparison iteration ${iteration} ===`);
  if (lastTimestamp) {
    const readableTimestamp = formatTimestamp(lastTimestamp);
    console.log(`Timestamp filter: < ${lastTimestamp} (${readableTimestamp})`);
  }

  // Check for errors
  if (goldskyResult.errors) {
    console.error("Goldsky errors:", goldskyResult.errors);
  }
  if (thegraphResult.errors) {
    console.error("TheGraph errors:", thegraphResult.errors);
  }

  const goldskyRetires = goldskyResult.data?.retires || [];
  const thegraphRetires = thegraphResult.data?.retires || [];

  console.log(`Goldsky: ${goldskyRetires.length} retires`);
  console.log(`TheGraph: ${thegraphRetires.length} retires`);

  // Show timestamp range
  if (goldskyRetires.length > 0) {
    const goldskyTimestamps = goldskyRetires.map(r => r.timestamp).sort();
    const newest = goldskyTimestamps[goldskyTimestamps.length - 1];
    const oldest = goldskyTimestamps[0];
    console.log(`Goldsky timestamp range: ${oldest} to ${newest}`);
    console.log(`  (${formatTimestamp(oldest)} to ${formatTimestamp(newest)})`);
  }
  if (thegraphRetires.length > 0) {
    const thegraphTimestamps = thegraphRetires.map(r => r.timestamp).sort();
    const newest = thegraphTimestamps[thegraphTimestamps.length - 1];
    const oldest = thegraphTimestamps[0];
    console.log(`TheGraph timestamp range: ${oldest} to ${newest}`);
    console.log(`  (${formatTimestamp(oldest)} to ${formatTimestamp(newest)})`);
  }

  // Create sets of hashes for comparison
  const goldskyHashes = new Set(goldskyRetires.map(r => r.hash));
  const thegraphHashes = new Set(thegraphRetires.map(r => r.hash));

  // Find differences
  const onlyInGoldsky = goldskyRetires.filter(r => !thegraphHashes.has(r.hash));
  const onlyInTheGraph = thegraphRetires.filter(r => !goldskyHashes.has(r.hash));
  const inBoth = goldskyRetires.filter(r => thegraphHashes.has(r.hash));

  console.log(`In both: ${inBoth.length}`);
  console.log(`Only in Goldsky: ${onlyInGoldsky.length}`);
  console.log(`Only in TheGraph: ${onlyInTheGraph.length}`);

  // Collect mismatches
  const mismatches: Mismatch[] = [
    ...onlyInGoldsky.map(r => ({ hash: r.hash, timestamp: r.timestamp, source: "goldsky" as const })),
    ...onlyInTheGraph.map(r => ({ hash: r.hash, timestamp: r.timestamp, source: "thegraph" as const }))
  ];

  if (onlyInGoldsky.length > 0) {
    console.log("\nHashes only in Goldsky:");
    onlyInGoldsky.slice(0, 10).forEach(r => console.log(`  - ${r.hash}`));
    if (onlyInGoldsky.length > 10) {
      console.log(`  ... and ${onlyInGoldsky.length - 10} more`);
    }
  }

  if (onlyInTheGraph.length > 0) {
    console.log("\nHashes only in TheGraph:");
    onlyInTheGraph.slice(0, 10).forEach(r => console.log(`  - ${r.hash}`));
    if (onlyInTheGraph.length > 10) {
      console.log(`  ... and ${onlyInTheGraph.length - 10} more`);
    }
  }

  // Check if results match
  if (onlyInGoldsky.length === 0 && onlyInTheGraph.length === 0 && goldskyRetires.length === thegraphRetires.length) {
    console.log("✓ Results match perfectly!");
  } else {
    console.log("✗ Results differ");
  }

  // Return the oldest timestamp from this batch for the next iteration
  // We need the minimum timestamp (oldest) since we're going backwards in time
  const allTimestamps = [
    ...goldskyRetires.map(r => r.timestamp),
    ...thegraphRetires.map(r => r.timestamp)
  ].filter(Boolean);
  
  let oldestTimestamp: string | null = null;
  if (allTimestamps.length > 0) {
    // Sort and get the minimum (oldest) timestamp
    oldestTimestamp = allTimestamps.sort((a, b) => parseInt(a) - parseInt(b))[0];
  }
  
  return { oldestTimestamp, mismatches };
}

function displayMismatchSummary(allMismatches: Mismatch[]): void {
  console.log("\n" + "=".repeat(80));
  console.log("MISMATCH SUMMARY");
  console.log("=".repeat(80));

  if (allMismatches.length === 0) {
    console.log("\n✓ No mismatches found! All records match between both APIs.");
    return;
  }

  const goldskyMismatches = allMismatches.filter(m => m.source === "goldsky");
  const thegraphMismatches = allMismatches.filter(m => m.source === "thegraph");

  console.log(`\nTotal mismatches: ${allMismatches.length}`);
  console.log(`  - Only in Goldsky: ${goldskyMismatches.length}`);
  console.log(`  - Only in TheGraph: ${thegraphMismatches.length}`);

  // Sort by timestamp (newest first)
  const sortedMismatches = [...allMismatches].sort((a, b) => 
    parseInt(b.timestamp) - parseInt(a.timestamp)
  );

  console.log("\n" + "-".repeat(80));
  console.log("MISMATCHES (sorted by timestamp, newest first):");
  console.log("-".repeat(80));

  sortedMismatches.forEach((mismatch, index) => {
    const readableTime = formatTimestamp(mismatch.timestamp);
    const source = mismatch.source === "goldsky" ? "Goldsky" : "TheGraph";
    console.log(`\n${index + 1}. [${source}]`);
    console.log(`   Hash: ${mismatch.hash}`);
    console.log(`   Timestamp (epoch): ${mismatch.timestamp}`);
    console.log(`   Timestamp (readable): ${readableTime}`);
  });

  console.log("\n" + "=".repeat(80));
}

async function main() {
  console.log("Starting comparison between Goldsky and TheGraph APIs");
  console.log("Using timestamp-based pagination (equivalent to processing ~100 batches)\n");

  let iteration = 1;
  const maxIterations = 20; // Equivalent to skip=100000 with first=1000
  let lastTimestamp: string | undefined = undefined;
  let totalProcessed = 0;
  const allMismatches: Mismatch[] = [];

  while (iteration <= maxIterations) {
    try {
      console.log(`\n[${new Date().toISOString()}] Processing iteration ${iteration}...`);

      // Make both queries in parallel
      const [goldskyResult, thegraphResult] = await Promise.all([
        queryGoldsky(lastTimestamp),
        queryTheGraph(lastTimestamp),
      ]);

      // Compare results and get the oldest timestamp for next iteration
      const compareResult = compareResults(goldskyResult, thegraphResult, iteration, lastTimestamp);

      // Collect mismatches
      allMismatches.push(...compareResult.mismatches);

      // Check if we got empty results (might indicate end of data)
      const goldskyCount = goldskyResult.data?.retires?.length || 0;
      const thegraphCount = thegraphResult.data?.retires?.length || 0;
      totalProcessed += Math.max(goldskyCount, thegraphCount);

      if (goldskyCount === 0 && thegraphCount === 0) {
        console.log("\nBoth APIs returned empty results. Reached end of data.");
        break;
      }

      // If we didn't get a timestamp, we can't continue
      if (!compareResult.oldestTimestamp) {
        console.log("\nNo timestamp found in results. Cannot continue pagination.");
        break;
      }

      // Update lastTimestamp for next iteration
      lastTimestamp = compareResult.oldestTimestamp;

      // Wait a bit to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 1000));

    } catch (error) {
      console.error(`\nError processing iteration ${iteration}:`, error);
      console.log("Continuing to next iteration...");
    }

    iteration++;
  }

  console.log(`\n=== Comparison complete ===`);
  console.log(`Total iterations: ${iteration - 1}`);
  console.log(`Total records processed: ~${totalProcessed}`);

  // Display mismatch summary
  displayMismatchSummary(allMismatches);
}

if (import.meta.main) {
  main().catch(console.error);
}

