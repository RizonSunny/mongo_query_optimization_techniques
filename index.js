const { MongoClient } = require("mongodb");
const readline = require("readline");

// ─── CONFIG ────────────────────────────────────────────────────
const MONGO_URI = "mongodb://localhost:27017";
const DB_NAME = "query_demo";
const COL_ORDERS = "orders";
const COL_PRODUCTS = "products";
const COL_USERS = "users";
const COL_SESSIONS = "sessions";
const COL_CUSTOMERS = "customers";
const TOTAL_DOCS = 100_000;

// ─── HELPERS ───────────────────────────────────────────────────
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});
const ask = (q) => new Promise((res) => rl.question(q, res));
const divider = () => console.log("\n" + "=".repeat(60) + "\n");
const subDivider = () => console.log("  " + "-".repeat(50));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findStage(executionStages, targetStage) {
  let stage = executionStages;
  while (stage) {
    if (stage.stage === targetStage) return stage;
    stage = stage.inputStage;
  }
  return null;
}

function getDeepestScanStage(executionStages) {
  let stage = executionStages;
  while (stage && stage.inputStage) {
    stage = stage.inputStage;
  }
  return stage;
}

function printExplainStats(label, explainResult) {
  const stats = explainResult.executionStats;
  const scanStage = getDeepestScanStage(stats.executionStages);
  console.log(`  ${label}`);
  console.log(`    Stage            : ${scanStage?.stage || stats.executionStages.stage}`);
  console.log(`    Execution time   : ${stats.executionTimeMillis} ms`);
  console.log(`    Keys examined    : ${stats.totalKeysExamined}`);
  console.log(`    Docs examined    : ${stats.totalDocsExamined}`);
  console.log(`    Docs returned    : ${stats.nReturned}`);
  const ixStage = findStage(stats.executionStages, "IXSCAN");
  if (ixStage && ixStage.isMultiKey !== undefined) {
    console.log(`    isMultiKey       : ${ixStage.isMultiKey}`);
  }
}

// Helper to extract execution stats from aggregation explain
// Handles both MongoDB formats:
//   Format 1 (classic): { stages: [{ $cursor: { executionStats: ... } }, ...] }
//   Format 2 (modern):  { executionStats: ..., queryPlanner: ... }
function getAggExplainStats(aggExplain) {
  // Format 1: stages array with $cursor
  if (aggExplain.stages) {
    const cursorStage = aggExplain.stages[0]?.$cursor;
    if (cursorStage?.executionStats) {
      return cursorStage.executionStats;
    }
  }
  // Format 2: top-level executionStats (MongoDB 8.x style)
  if (aggExplain.executionStats) {
    return aggExplain.executionStats;
  }
  return null;
}

function printAggExplainStats(label, aggExplain) {
  const stats = getAggExplainStats(aggExplain);
  if (!stats) {
    console.log(`  ${label}`);
    console.log("    (Could not extract stats from explain output)");
    return;
  }
  const scanStage = getDeepestScanStage(stats.executionStages);
  console.log(`  ${label}`);
  console.log(`    Scan stage       : ${scanStage?.stage || stats.executionStages?.stage || "unknown"}`);
  console.log(`    Execution time   : ${stats.executionTimeMillis} ms`);
  console.log(`    Keys examined    : ${stats.totalKeysExamined}`);
  console.log(`    Docs examined    : ${stats.totalDocsExamined}`);
  console.log(`    Docs returned    : ${stats.nReturned}`);
}

// ─── SEED DATA ─────────────────────────────────────────────────
async function seedOrders(db) {
  const collection = db.collection(COL_ORDERS);
  const count = await collection.countDocuments();
  if (count >= TOTAL_DOCS) {
    console.log(`  [orders] Already has ${count} docs. Skipping.`);
    return;
  }

  console.log(`  [orders] Inserting ${TOTAL_DOCS} docs...`);
  await collection.deleteMany({});

  const customers = Array.from({ length: 500 }, (_, i) => `CUST_${String(i).padStart(4, "0")}`);
  const statuses = ["pending", "shipped", "delivered", "cancelled"];

  const BATCH = 10_000;
  for (let i = 0; i < TOTAL_DOCS; i += BATCH) {
    const batch = [];
    for (let j = 0; j < BATCH && i + j < TOTAL_DOCS; j++) {
      batch.push({
        customerId: customers[Math.floor(Math.random() * customers.length)],
        product: `Product_${Math.floor(Math.random() * 200)}`,
        totalAmount: parseFloat((Math.random() * 500 + 5).toFixed(2)),
        status: statuses[Math.floor(Math.random() * statuses.length)],
        orderDate: new Date(Date.now() - Math.floor(Math.random() * 365 * 24 * 60 * 60 * 1000)),
      });
    }
    await collection.insertMany(batch);
    process.stdout.write(`    Inserted ${Math.min(i + BATCH, TOTAL_DOCS)} / ${TOTAL_DOCS}\r`);
  }
  console.log("\n  [orders] Done!");
}

async function seedProducts(db) {
  const collection = db.collection(COL_PRODUCTS);
  const count = await collection.countDocuments();
  if (count >= 10000) {
    console.log(`  [products] Already has ${count} docs. Skipping.`);
    return;
  }

  console.log("  [products] Inserting 10,000 docs with array tags...");
  await collection.deleteMany({});

  const allTags = ["electronics", "clothing", "food", "sports", "books", "toys", "home", "garden", "auto", "health"];
  const batch = [];
  for (let i = 0; i < 10000; i++) {
    const numTags = Math.floor(Math.random() * 4) + 1;
    const shuffled = [...allTags].sort(() => Math.random() - 0.5);
    const tags = shuffled.slice(0, numTags);
    batch.push({
      name: `Product_${i}`,
      price: parseFloat((Math.random() * 200 + 5).toFixed(2)),
      tags: tags,
      category: allTags[Math.floor(Math.random() * allTags.length)],
      inStock: Math.random() > 0.3,
    });
  }
  for (let i = 0; i < 5; i++) {
    batch.push({
      name: `Rare_Item_${i}`,
      price: parseFloat((Math.random() * 1000 + 500).toFixed(2)),
      tags: ["ULTRA_RARE", "limited_edition"],
      category: "collectibles",
      inStock: true,
    });
  }
  await collection.insertMany(batch);
  console.log("  [products] Done! (10,005 docs)");
}

async function seedUsers(db) {
  const collection = db.collection(COL_USERS);
  const count = await collection.countDocuments();
  if (count >= 10000) {
    console.log(`  [users] Already has ${count} docs. Skipping.`);
    return;
  }

  console.log("  [users] Inserting 10,000 docs (some missing optional fields)...");
  await collection.deleteMany({});

  const batch = [];
  for (let i = 0; i < 10000; i++) {
    const user = {
      username: `user_${String(i).padStart(5, "0")}`,
      email: `user${i}@example.com`,
      isActive: Math.random() > 0.1,
      gender: Math.random() > 0.5 ? "M" : "F",
      createdAt: new Date(Date.now() - Math.floor(Math.random() * 730 * 24 * 60 * 60 * 1000)),
    };
    if (Math.random() < 0.3) {
      user.phoneNumber = `555-${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`;
    }
    if (Math.random() < 0.2) {
      user.secondaryEmail = `alt_user${i}@backup.com`;
    }
    batch.push(user);
  }
  await collection.insertMany(batch);
  console.log("  [users] Done!");
}

async function seedSessions(db) {
  const collection = db.collection(COL_SESSIONS);
  await collection.deleteMany({});
  console.log("  [sessions] Inserting 20 sample sessions for TTL demo...");

  const batch = [];
  for (let i = 0; i < 20; i++) {
    batch.push({
      sessionId: `sess_${String(i).padStart(3, "0")}`,
      userId: `user_${String(Math.floor(Math.random() * 1000)).padStart(5, "0")}`,
      createdAt: new Date(Date.now() - i * 10 * 1000),
      data: { page: "/dashboard", action: "view" },
    });
  }
  await collection.insertMany(batch);
  console.log("  [sessions] Done!");
}

async function seedCustomers(db) {
  const collection = db.collection(COL_CUSTOMERS);
  const count = await collection.countDocuments();
  if (count >= 500) {
    console.log(`  [customers] Already has ${count} docs. Skipping.`);
    return;
  }

  console.log("  [customers] Inserting 500 customer docs for $lookup demos...");
  await collection.deleteMany({});

  const cities = ["New York", "London", "Tokyo", "Berlin", "Sydney", "Paris", "Mumbai", "Toronto", "Seoul", "Dubai"];
  const tiers = ["bronze", "silver", "gold", "platinum"];
  const batch = [];
  for (let i = 0; i < 500; i++) {
    batch.push({
      _id: `CUST_${String(i).padStart(4, "0")}`,
      name: `Customer_${i}`,
      email: `customer${i}@shop.com`,
      city: cities[Math.floor(Math.random() * cities.length)],
      tier: tiers[Math.floor(Math.random() * tiers.length)],
      joinedAt: new Date(Date.now() - Math.floor(Math.random() * 730 * 24 * 60 * 60 * 1000)),
      metadata: {
        notes: "x".repeat(200),
        preferences: { theme: "dark", lang: "en", notifications: true },
        history: Array.from({ length: 20 }, (_, j) => `action_${j}`),
      },
    });
  }
  await collection.insertMany(batch);
  console.log("  [customers] Done!");
}

async function seedAll(db) {
  divider();
  console.log("SEEDING ALL COLLECTIONS");
  divider();
  await seedOrders(db);
  await seedProducts(db);
  await seedUsers(db);
  await seedSessions(db);
  await seedCustomers(db);
  console.log("\n  All collections ready!\n");
}

// ================================================================
//  PART 1: Query Execution Basics
// ================================================================

// DEMO 1: Collection Scan vs Index Scan
async function demo1_collscan_vs_ixscan(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 1: COLLECTION SCAN vs INDEX SCAN");
  console.log("  Query: Find all orders for customer 'CUST_0042'");
  divider();

  try { await collection.dropIndex("customerId_1"); } catch {}

  console.log("  --- Without Index (COLLSCAN) ---\n");
  const e1 = await collection.find({ customerId: "CUST_0042" }).explain("executionStats");
  printExplainStats("COLLSCAN Result:", e1);

  console.log("\n  Creating index on { customerId: 1 } ...");
  await collection.createIndex({ customerId: 1 });
  console.log("  Index created!\n");

  console.log("  --- With Index (IXSCAN) ---\n");
  const e2 = await collection.find({ customerId: "CUST_0042" }).explain("executionStats");
  printExplainStats("IXSCAN Result:", e2);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  COLLSCAN examined ALL docs. IXSCAN examined only matching ones.");
}

// DEMO 2: Compound Index & Prefix Rule
async function demo2_compound_index(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 2: COMPOUND INDEX & PREFIX RULE");
  divider();

  try { await collection.dropIndex("customerId_1_orderDate_-1"); } catch {}
  console.log("  Creating compound index { customerId: 1, orderDate: -1 } ...\n");
  await collection.createIndex({ customerId: 1, orderDate: -1 });

  console.log("  --- Query 1: filter on customerId (PREFIX - uses index) ---");
  const e1 = await collection.find({ customerId: "CUST_0100" }).explain("executionStats");
  printExplainStats("", e1);

  console.log("\n  --- Query 2: filter on customerId + orderDate (FULL KEY) ---");
  const e2 = await collection
    .find({ customerId: "CUST_0100", orderDate: { $gte: new Date("2024-06-01") } })
    .explain("executionStats");
  printExplainStats("", e2);

  console.log("\n  --- Query 3: filter on orderDate ONLY (NO PREFIX - COLLSCAN!) ---");
  const e3 = await collection
    .find({ orderDate: { $gte: new Date("2024-06-01") } })
    .explain("executionStats");
  printExplainStats("", e3);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Compound indexes only work with PREFIX fields.");
  console.log("  Skipping the first field = COLLSCAN!");
}

// DEMO 3: Covered Query (Index-Only)
async function demo3_covered_query(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 3: COVERED QUERY (Index-Only)");
  divider();

  try { await collection.dropIndex("customerId_1_totalAmount_1"); } catch {}
  console.log("  Creating index { customerId: 1, totalAmount: 1 } ...\n");
  await collection.createIndex({ customerId: 1, totalAmount: 1 });

  console.log("  --- Covered: project only indexed fields, exclude _id ---");
  const e1 = await collection
    .find({ customerId: "CUST_0042" }, { projection: { totalAmount: 1, _id: 0 } })
    .explain("executionStats");
  printExplainStats("Covered (docsExamined should be 0!):", e1);

  console.log("\n  --- NOT Covered: includes 'status' (not in index) ---");
  const e2 = await collection
    .find({ customerId: "CUST_0042" }, { projection: { totalAmount: 1, status: 1, _id: 0 } })
    .explain("executionStats");
  printExplainStats("Non-Covered (docsExamined > 0):", e2);

  console.log("\n  --- NOT Covered: forgot _id: 0 ---");
  const e3 = await collection
    .find({ customerId: "CUST_0042" }, { projection: { totalAmount: 1 } })
    .explain("executionStats");
  printExplainStats("Missing _id:0 (docsExamined > 0):", e3);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Covered query = docsExamined: 0 (answered entirely from index).");
  console.log("  ALL projected fields must be in the index + _id excluded.");
}

// ================================================================
//  PART 2: Index Types & Strategy
// ================================================================

// DEMO 4: Single-Field Index
async function demo4_single_field(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 4: SINGLE-FIELD INDEX");
  divider();

  try { await collection.dropIndex("product_1"); } catch {}
  try { await collection.dropIndex("totalAmount_-1"); } catch {}

  console.log('  --- Query: { product: "Product_42" } WITHOUT index ---');
  const e1 = await collection.find({ product: "Product_42" }).explain("executionStats");
  printExplainStats("No index:", e1);

  console.log("\n  Creating index { product: 1 } ...\n");
  await collection.createIndex({ product: 1 });

  console.log("  --- Same query WITH index ---");
  const e2 = await collection.find({ product: "Product_42" }).explain("executionStats");
  printExplainStats("With index:", e2);

  console.log("\n  Creating index { totalAmount: -1 } ...\n");
  await collection.createIndex({ totalAmount: -1 });

  console.log("  --- Range query: { totalAmount: { $gt: 450 } } ---");
  const e3 = await collection.find({ totalAmount: { $gt: 450 } }).explain("executionStats");
  printExplainStats("Range with index:", e3);

  console.log("\n  --- Sort: .sort({ totalAmount: -1 }).limit(5) ---");
  const e4 = await collection.find().sort({ totalAmount: -1 }).limit(5).explain("executionStats");
  const sortStage = findStage(e4.executionStats.executionStages, "SORT");
  printExplainStats("Sort with index:", e4);
  console.log(`    In-memory SORT?  : ${sortStage ? "YES (expensive!)" : "NO (index provides order)"}`);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Single-field indexes: equality, range, AND sorting.");
  console.log("  Direction (1/-1) doesn't matter for single-field queries.");
}

// DEMO 5: Multikey Index (Arrays)
async function demo5_multikey(db) {
  const collection = db.collection(COL_PRODUCTS);
  divider();
  console.log("  DEMO 5: MULTIKEY INDEX (Arrays)");
  console.log("  Collection: products (each has a 'tags' array)");
  divider();

  try { await collection.dropIndex("tags_1"); } catch {}
  try { await collection.dropIndex("category_1_tags_1"); } catch {}

  const sample = await collection.findOne({});
  console.log("  Sample document:");
  console.log(`    name: ${sample.name}`);
  console.log(`    tags: [${sample.tags.join(", ")}]`);
  console.log(`    category: ${sample.category}\n`);

  console.log('  --- Query: { tags: "electronics" } WITHOUT index ---');
  const e1 = await collection.find({ tags: "electronics" }).explain("executionStats");
  printExplainStats("No index:", e1);

  console.log("\n  Creating index { tags: 1 } ...\n");
  await collection.createIndex({ tags: 1 });

  console.log("  --- Same query WITH multikey index ---");
  const e2 = await collection.find({ tags: "electronics" }).explain("executionStats");
  printExplainStats("Multikey index:", e2);
  console.log("    ^ Notice isMultiKey: true!\n");

  subDivider();
  console.log("  SELECTIVITY: common vs rare tag\n");

  console.log('  --- Common tag: "electronics" ---');
  const e3 = await collection.find({ tags: "electronics" }).explain("executionStats");
  console.log(`    Keys examined: ${e3.executionStats.totalKeysExamined} | Returned: ${e3.executionStats.nReturned}`);

  console.log('\n  --- Rare tag: "ULTRA_RARE" (only 5 docs) ---');
  const e4 = await collection.find({ tags: "ULTRA_RARE" }).explain("executionStats");
  console.log(`    Keys examined: ${e4.executionStats.totalKeysExamined} | Returned: ${e4.executionStats.nReturned}`);
  console.log("    ^ High selectivity = index is extremely effective!\n");

  subDivider();
  console.log("  COMPOUND MULTIKEY: { category: 1, tags: 1 }\n");
  console.log("  Rule: At most ONE field can be an array.\n");
  await collection.createIndex({ category: 1, tags: 1 });
  console.log("  Created! (category=string, tags=array = allowed)\n");

  const e5 = await collection
    .find({ category: "electronics", tags: "sports" })
    .explain("executionStats");
  printExplainStats("Compound multikey query:", e5);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  MongoDB indexes EACH array element separately (multikey).");
  console.log("  Max ONE array field per compound index.");
}

// DEMO 6: Index Selectivity
async function demo6_selectivity(db) {
  const collection = db.collection(COL_USERS);
  divider();
  console.log("  DEMO 6: INDEX SELECTIVITY");
  console.log("  Which fields make good indexes?");
  divider();

  const totalUsers = await collection.countDocuments();
  const distinctEmail = (await collection.distinct("email")).length;
  const distinctGender = (await collection.distinct("gender")).length;
  const distinctActive = (await collection.distinct("isActive")).length;
  const distinctUsername = (await collection.distinct("username")).length;

  console.log(`  Total documents: ${totalUsers}\n`);
  console.log("  +-------------------+--------------+--------------+--------------+");
  console.log("  | Field             | Distinct Vals| Selectivity  | Index Value  |");
  console.log("  +-------------------+--------------+--------------+--------------+");

  const fields = [
    { name: "username", distinct: distinctUsername },
    { name: "email", distinct: distinctEmail },
    { name: "gender", distinct: distinctGender },
    { name: "isActive", distinct: distinctActive },
  ];

  for (const f of fields) {
    const selectivity = ((f.distinct / totalUsers) * 100).toFixed(1);
    let value = "POOR";
    if (selectivity > 90) value = "EXCELLENT";
    else if (selectivity > 10) value = "GOOD";
    console.log(
      `  | ${f.name.padEnd(17)} | ${String(f.distinct).padEnd(12)} | ${(selectivity + "%").padEnd(12)} | ${value.padEnd(12)} |`
    );
  }
  console.log("  +-------------------+--------------+--------------+--------------+\n");

  subDivider();
  console.log("  QUERY COMPARISON: high vs low selectivity\n");

  try { await collection.dropIndex("email_1"); } catch {}
  try { await collection.dropIndex("gender_1"); } catch {}

  await collection.createIndex({ email: 1 });
  await collection.createIndex({ gender: 1 });

  console.log('  --- High selectivity: { email: "user42@example.com" } ---');
  const e1 = await collection.find({ email: "user42@example.com" }).explain("executionStats");
  printExplainStats("", e1);

  console.log('\n  --- Low selectivity: { gender: "M" } ---');
  const e2 = await collection.find({ gender: "M" }).explain("executionStats");
  printExplainStats("", e2);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  High selectivity (many unique values) = great index.");
  console.log("  Low selectivity (few unique values) = scans most data anyway.");
}

// DEMO 7: Sparse vs Partial Indexes
async function demo7_sparse_partial(db) {
  const collection = db.collection(COL_USERS);
  divider();
  console.log("  DEMO 7: SPARSE vs PARTIAL INDEXES");
  divider();

  try { await collection.dropIndex("phoneNumber_1"); } catch {}
  try { await collection.dropIndex("phoneNumber_sparse"); } catch {}
  try { await collection.dropIndex("username_active_partial"); } catch {}

  const totalDocs = await collection.countDocuments();
  const withPhone = await collection.countDocuments({ phoneNumber: { $exists: true } });
  const withoutPhone = totalDocs - withPhone;

  console.log(`  Total users        : ${totalDocs}`);
  console.log(`  With phoneNumber   : ${withPhone} (${((withPhone / totalDocs) * 100).toFixed(0)}%)`);
  console.log(`  Without phoneNumber: ${withoutPhone} (${((withoutPhone / totalDocs) * 100).toFixed(0)}%)\n`);

  // SPARSE INDEX
  subDivider();
  console.log("  SPARSE INDEX: only indexes docs WHERE field EXISTS\n");

  console.log("  Creating SPARSE index { phoneNumber: 1 } ...\n");
  await collection.createIndex({ phoneNumber: 1 }, { sparse: true, name: "phoneNumber_sparse" });

  const sparseIdx = await collection.find({ phoneNumber: "555-0042" }).explain("executionStats");
  printExplainStats("Sparse index query:", sparseIdx);

  console.log("\n  +--------------------+----------------+----------------+");
  console.log("  | Index Type         | Regular        | Sparse         |");
  console.log("  +--------------------+----------------+----------------+");
  console.log(`  | Indexes docs       | ALL ${totalDocs.toString().padEnd(10)} | Only ${withPhone.toString().padEnd(9)} |`);
  console.log("  | Skips null docs    | NO             | YES            |");
  console.log("  +--------------------+----------------+----------------+\n");

  // PARTIAL INDEX
  subDivider();
  console.log("  PARTIAL INDEX: custom filter decides what gets indexed\n");

  const activeCount = await collection.countDocuments({ isActive: true });
  console.log(`  Active users: ${activeCount} / ${totalDocs}\n`);

  console.log("  Creating partial index:");
  console.log("  { username: 1 } where { isActive: true }\n");

  await collection.createIndex(
    { username: 1 },
    { partialFilterExpression: { isActive: true }, name: "username_active_partial" }
  );

  console.log("  --- Query with isActive: true (MATCHES filter) ---");
  const e1 = await collection
    .find({ username: "user_00042", isActive: true })
    .explain("executionStats");
  printExplainStats("Uses partial index:", e1);

  console.log("\n  --- Query WITHOUT isActive (CANNOT use partial index) ---");
  const e2 = await collection
    .find({ username: "user_00042" })
    .explain("executionStats");
  printExplainStats("Cannot use partial:", e2);

  console.log("\n  --- Query with isActive: false (WRONG value) ---");
  const e3 = await collection
    .find({ username: "user_00042", isActive: false })
    .explain("executionStats");
  printExplainStats("Cannot use partial:", e3);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Sparse: skips docs missing the field.");
  console.log("  Partial: custom filter (more flexible, preferred).");
  console.log("  Partial index ONLY works when query matches the filter expression.");
}

// DEMO 8: TTL Index
async function demo8_ttl(db) {
  const collection = db.collection(COL_SESSIONS);
  divider();
  console.log("  DEMO 8: TTL INDEX (Time-To-Live)");
  console.log("  Auto-delete documents after a set time period");
  divider();

  try { await collection.dropIndex("createdAt_1"); } catch {}
  try { await collection.dropIndex("createdAt_ttl"); } catch {}

  await collection.deleteMany({});
  const batch = [];
  const now = Date.now();
  for (let i = 0; i < 20; i++) {
    batch.push({
      sessionId: `sess_${String(i).padStart(3, "0")}`,
      userId: `user_${String(Math.floor(Math.random() * 1000)).padStart(5, "0")}`,
      createdAt: new Date(now - i * 15 * 1000),
      data: { page: "/dashboard" },
    });
  }
  await collection.insertMany(batch);

  const beforeCount = await collection.countDocuments();
  console.log(`  Inserted ${beforeCount} sessions (each 15 seconds apart)\n`);

  const oldest = await collection.find().sort({ createdAt: 1 }).limit(1).toArray();
  const oldestAge = Math.round((now - oldest[0].createdAt.getTime()) / 1000);
  console.log(`  Oldest session age: ~${oldestAge} seconds`);
  console.log(`  Newest session age: ~0 seconds\n`);

  const TTL_SECONDS = 120;
  console.log(`  Creating TTL index: expireAfterSeconds = ${TTL_SECONDS} (2 minutes)\n`);
  await collection.createIndex(
    { createdAt: 1 },
    { expireAfterSeconds: TTL_SECONDS, name: "createdAt_ttl" }
  );

  const indexes = await collection.indexes();
  const ttlIdx = indexes.find((i) => i.name === "createdAt_ttl");
  console.log("  Index created:");
  console.log(`    Name              : ${ttlIdx.name}`);
  console.log(`    Key               : ${JSON.stringify(ttlIdx.key)}`);
  console.log(`    expireAfterSeconds: ${ttlIdx.expireAfterSeconds}\n`);

  subDivider();
  console.log("  HOW TTL WORKS:\n");
  console.log("  * MongoDB background thread runs every ~60 seconds");
  console.log("  * Checks: (current_time - doc.createdAt) > expireAfterSeconds?");
  console.log("  * If yes = document is AUTOMATICALLY deleted");
  console.log(`  * Sessions older than ${TTL_SECONDS}s will be removed\n`);

  const expireCutoff = new Date(now - TTL_SECONDS * 1000);
  const wouldExpire = await collection.countDocuments({ createdAt: { $lt: expireCutoff } });
  const wouldSurvive = beforeCount - wouldExpire;

  console.log(`  Right now:`);
  console.log(`    Would be expired : ${wouldExpire} sessions (older than ${TTL_SECONDS}s)`);
  console.log(`    Would survive    : ${wouldSurvive} sessions (newer than ${TTL_SECONDS}s)\n`);

  console.log("  Waiting 10 seconds to check if TTL thread has run...\n");
  await sleep(10000);

  const afterCount = await collection.countDocuments();
  if (afterCount < beforeCount) {
    console.log(`  TTL kicked in! Docs reduced: ${beforeCount} -> ${afterCount}`);
  } else {
    console.log(`  Docs still: ${afterCount} (TTL thread runs every ~60s, may need more time)`);
    console.log("  Tip: Re-run this demo after a minute to see docs disappear!");
  }

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  TTL auto-deletes expired docs (sessions, logs, OTPs).");
  console.log("  Must be Date field. Single-field only. ~60s delay.");
}

// DEMO 9: ESR Rule (Equality -> Sort -> Range)
async function demo9_esr_rule(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 9: THE ESR RULE");
  console.log('  "Compound index order: Equality -> Sort -> Range"');
  divider();

  try { await collection.dropIndex("status_1_totalAmount_-1_orderDate_1"); } catch {}
  try { await collection.dropIndex("orderDate_1_totalAmount_-1_status_1"); } catch {}
  try { await collection.dropIndex("status_1_orderDate_1_totalAmount_-1"); } catch {}

  const query = { status: "shipped", orderDate: { $gte: new Date("2024-06-01") } };
  const sort = { totalAmount: -1 };
  const projection = { customerId: 1, totalAmount: 1, status: 1, _id: 0 };

  console.log("  The query to optimize:\n");
  console.log('    db.orders.find(');
  console.log('      { status: "shipped", orderDate: { $gte: "2024-06-01" } }');
  console.log('    ).sort({ totalAmount: -1 }).limit(10)\n');
  console.log("    status      = EQUALITY (E)");
  console.log("    totalAmount = SORT     (S)");
  console.log("    orderDate   = RANGE    (R)\n");

  subDivider();

  // BAD: R-S-E
  console.log("\n  --- BAD: { orderDate, totalAmount, status } (R-S-E) ---\n");
  await collection.createIndex({ orderDate: 1, totalAmount: -1, status: 1 });
  const eBad = await collection.find(query, { projection }).sort(sort).limit(10).explain("executionStats");
  printExplainStats("R-S-E (wrong order):", eBad);
  const badSort = findStage(eBad.executionStats.executionStages, "SORT");
  console.log(`    In-memory SORT?  : ${badSort ? "YES (expensive!)" : "NO"}`);
  await collection.dropIndex("orderDate_1_totalAmount_-1_status_1");

  // MEDIUM: E-R-S
  console.log("\n  --- MEDIUM: { status, orderDate, totalAmount } (E-R-S) ---\n");
  await collection.createIndex({ status: 1, orderDate: 1, totalAmount: -1 });
  const eMed = await collection.find(query, { projection }).sort(sort).limit(10).explain("executionStats");
  printExplainStats("E-R-S (sort out of place):", eMed);
  const medSort = findStage(eMed.executionStats.executionStages, "SORT");
  console.log(`    In-memory SORT?  : ${medSort ? "YES (range broke sort order)" : "NO"}`);
  await collection.dropIndex("status_1_orderDate_1_totalAmount_-1");

  // BEST: E-S-R
  console.log("\n  --- BEST: { status, totalAmount, orderDate } (E-S-R) ---\n");
  await collection.createIndex({ status: 1, totalAmount: -1, orderDate: 1 });
  const eBest = await collection.find(query, { projection }).sort(sort).limit(10).explain("executionStats");
  printExplainStats("E-S-R (ESR rule):", eBest);
  const bestSort = findStage(eBest.executionStats.executionStages, "SORT");
  console.log(`    In-memory SORT?  : ${bestSort ? "YES" : "NO (free sort from index!)"}`);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log('  "Equality -> Sort -> Range" = best performance.');
  console.log("  Equality filters first, sort is free from index, range last.");
}

// DEMO 10: explain() & Query Analysis
async function demo10_explain_analysis(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 10: explain() & QUERY ANALYSIS");
  console.log("  Learn to read explain() output and spot red flags");
  divider();

  try { await collection.dropIndex("customerId_1"); } catch {}

  // ── FULL EXPLAIN WALKTHROUGH ──
  console.log("  --- Full explain() output breakdown ---\n");
  console.log('  Query: db.orders.find({ customerId: "CUST_0042" })\n');

  // First without index to show a problematic query
  const explainBad = await collection
    .find({ customerId: "CUST_0042" })
    .explain("executionStats");

  const badStats = explainBad.executionStats;
  const badPlan = explainBad.queryPlanner.winningPlan;

  console.log("  +---------------------------------------------------------+");
  console.log("  |  FIELD                  |  VALUE           |  MEANING    |");
  console.log("  +---------------------------------------------------------+");
  console.log(`  |  winningPlan.stage      |  ${String(badPlan.stage).padEnd(16)} |  Top stage  |`);
  console.log(`  |  executionTimeMillis    |  ${String(badStats.executionTimeMillis + " ms").padEnd(16)} |  Total time |`);
  console.log(`  |  totalKeysExamined      |  ${String(badStats.totalKeysExamined).padEnd(16)} |  Index keys |`);
  console.log(`  |  totalDocsExamined      |  ${String(badStats.totalDocsExamined).padEnd(16)} |  Docs read  |`);
  console.log(`  |  nReturned              |  ${String(badStats.nReturned).padEnd(16)} |  Results    |`);
  console.log("  +---------------------------------------------------------+\n");

  // RED FLAG detection
  subDivider();
  console.log("  RED FLAG ANALYSIS\n");

  const ratio = badStats.totalDocsExamined / (badStats.nReturned || 1);
  const isCollScan = !findStage(badStats.executionStages, "IXSCAN");

  console.log("  Checking for performance problems...\n");

  // Red flag 1: COLLSCAN
  if (isCollScan) {
    console.log("  [RED FLAG 1] COLLSCAN detected!");
    console.log("    -> No index used. Full collection scan.");
    console.log("    -> Fix: Create an index on the query fields.\n");
  } else {
    console.log("  [OK] IXSCAN detected - index is being used.\n");
  }

  // Red flag 2: Docs examined >> returned
  console.log(`  [RED FLAG 2] Docs examined vs returned ratio:`);
  console.log(`    Examined: ${badStats.totalDocsExamined}  |  Returned: ${badStats.nReturned}  |  Ratio: ${ratio.toFixed(1)}x`);
  if (ratio > 10) {
    console.log("    -> PROBLEM! Examining " + ratio.toFixed(0) + "x more docs than returned.");
    console.log('    -> "If docs examined >> returned, it\'s a sign of missing or ineffective indexes."\n');
  } else if (ratio > 2) {
    console.log("    -> WARNING: Examining more docs than needed. Consider better indexes.\n");
  } else {
    console.log("    -> GOOD: Ratio is close to 1:1.\n");
  }

  // Red flag 3: In-memory sort
  const hasSort = findStage(badStats.executionStages, "SORT");
  console.log(`  [RED FLAG 3] In-memory SORT: ${hasSort ? "YES - expensive!" : "NO - good"}`);
  if (hasSort) {
    console.log("    -> MongoDB is sorting in memory instead of using index order.");
    console.log("    -> Fix: Add sort field to your index (ESR rule).\n");
  }

  // Now fix it with an index
  subDivider();
  console.log("\n  --- Now let's FIX it with an index ---\n");
  console.log("  Creating index { customerId: 1 } ...\n");
  await collection.createIndex({ customerId: 1 });

  const explainGood = await collection
    .find({ customerId: "CUST_0042" })
    .explain("executionStats");

  const goodStats = explainGood.executionStats;
  const goodRatio = goodStats.totalDocsExamined / (goodStats.nReturned || 1);

  console.log("  AFTER INDEX:\n");
  console.log(`    executionTimeMillis : ${goodStats.executionTimeMillis} ms`);
  console.log(`    totalKeysExamined   : ${goodStats.totalKeysExamined}`);
  console.log(`    totalDocsExamined   : ${goodStats.totalDocsExamined}`);
  console.log(`    nReturned           : ${goodStats.nReturned}`);
  console.log(`    Ratio               : ${goodRatio.toFixed(1)}x\n`);

  // Side-by-side comparison
  subDivider();
  console.log("\n  BEFORE vs AFTER comparison:\n");
  console.log("  +----------------------+-----------------+-----------------+");
  console.log("  | Metric               | Before (no idx) | After (indexed) |");
  console.log("  +----------------------+-----------------+-----------------+");
  console.log(`  | Execution time       | ${(badStats.executionTimeMillis + " ms").padEnd(15)} | ${(goodStats.executionTimeMillis + " ms").padEnd(15)} |`);
  console.log(`  | Docs examined        | ${String(badStats.totalDocsExamined).padEnd(15)} | ${String(goodStats.totalDocsExamined).padEnd(15)} |`);
  console.log(`  | Keys examined        | ${String(badStats.totalKeysExamined).padEnd(15)} | ${String(goodStats.totalKeysExamined).padEnd(15)} |`);
  console.log(`  | Docs returned        | ${String(badStats.nReturned).padEnd(15)} | ${String(goodStats.nReturned).padEnd(15)} |`);
  console.log(`  | Examine/Return ratio | ${(ratio.toFixed(1) + "x").padEnd(15)} | ${(goodRatio.toFixed(1) + "x").padEnd(15)} |`);
  console.log(`  | Scan type            | ${"COLLSCAN".padEnd(15)} | ${"IXSCAN".padEnd(15)} |`);
  console.log("  +----------------------+-----------------+-----------------+");

  // ── WINNING PLAN DEEP DIVE ──
  subDivider();
  console.log("\n  WINNING PLAN structure (how to read it):\n");
  console.log("  The explain output shows a TREE of stages:\n");

  const goodPlan = explainGood.queryPlanner.winningPlan;
  function printPlanTree(plan, depth = 0) {
    const indent = "    " + "  ".repeat(depth);
    console.log(`${indent}Stage: ${plan.stage}`);
    if (plan.indexName) console.log(`${indent}  indexName: ${plan.indexName}`);
    if (plan.keyPattern) console.log(`${indent}  keyPattern: ${JSON.stringify(plan.keyPattern)}`);
    if (plan.direction) console.log(`${indent}  direction: ${plan.direction}`);
    if (plan.inputStage) {
      console.log(`${indent}  |`);
      console.log(`${indent}  v`);
      printPlanTree(plan.inputStage, depth + 1);
    }
  }
  printPlanTree(goodPlan);

  console.log("\n  Read bottom-up: IXSCAN finds keys -> FETCH gets full docs\n");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log('  "If docs examined >> returned docs, it\'s a strong sign');
  console.log('   of missing or ineffective indexes."');
  console.log("  Always check: COLLSCAN?, ratio, in-memory SORT?");
}

// ================================================================
//  PART 4: Aggregation Optimization
// ================================================================

// DEMO 13: $match as early as possible
async function demo13_match_early(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 13: $match AS EARLY AS POSSIBLE");
  console.log('  "Reduce data as early as possible in the pipeline"');
  divider();

  try { await collection.dropIndex("status_1"); } catch {}
  await collection.createIndex({ status: 1 });

  // BAD: $group first, $match later
  console.log("  --- BAD: $group ALL docs THEN $match ---\n");
  console.log("  Pipeline:");
  console.log("    $group  -> processes ALL 100k docs");
  console.log("    $match  -> filters grouped results after\n");

  const startBad = Date.now();
  const badResult = await collection.aggregate([
    { $group: { _id: "$customerId", total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
    { $match: { total: { $gt: 5000 } } },
  ]).toArray();
  const timeBad = Date.now() - startBad;

  console.log(`    Time             : ${timeBad} ms`);
  console.log(`    Results          : ${badResult.length} customers`);
  console.log(`    Docs processed   : ALL ${TOTAL_DOCS} (no early filtering)\n`);

  // GOOD: $match first, $group on filtered set
  console.log("  --- GOOD: $match FIRST, then $group ---\n");
  console.log("  Pipeline:");
  console.log('    $match  -> filters to status:"delivered" (~25k docs)');
  console.log("    $group  -> processes only filtered docs\n");

  const startGood = Date.now();
  const goodResult = await collection.aggregate([
    { $match: { status: "delivered" } },
    { $group: { _id: "$customerId", total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
    { $match: { total: { $gt: 1000 } } },
  ]).toArray();
  const timeGood = Date.now() - startGood;

  const deliveredCount = await collection.countDocuments({ status: "delivered" });
  console.log(`    Time             : ${timeGood} ms`);
  console.log(`    Results          : ${goodResult.length} customers`);
  console.log(`    Docs processed   : ~${deliveredCount} (only "delivered")\n`);

  // Show explain to prove index usage
  subDivider();
  console.log("  INDEX USAGE in aggregation\n");

  const explainGood = await collection.aggregate([
    { $match: { status: "delivered" } },
    { $group: { _id: "$customerId", total: { $sum: "$totalAmount" } } },
  ]).explain("executionStats");

  printAggExplainStats("$match + $group pipeline:", explainGood);

  // Comparison table
  console.log("\n  +--------------------+-----------------+-----------------+");
  console.log("  | Metric             | BAD (late)      | GOOD (early)    |");
  console.log("  +--------------------+-----------------+-----------------+");
  console.log(`  | Time               | ${(timeBad + " ms").padEnd(15)} | ${(timeGood + " ms").padEnd(15)} |`);
  console.log(`  | Docs into $group   | ${String(TOTAL_DOCS).padEnd(15)} | ${String(deliveredCount).padEnd(15)} |`);
  console.log(`  | Index used?        | ${"NO".padEnd(15)} | ${"YES".padEnd(15)} |`);
  console.log("  +--------------------+-----------------+-----------------+");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  $match at the START uses indexes and reduces data for all stages.");
  console.log("  $match after $group/$unwind = COLLSCAN on transformed data.");
}

// DEMO 14: $project to reduce payload
async function demo14_project_payload(db) {
  const collection = db.collection(COL_ORDERS);
  const customers = db.collection(COL_CUSTOMERS);
  divider();
  console.log("  DEMO 14: $project TO REDUCE PAYLOAD");
  console.log("  Smaller documents = less memory across all stages");
  divider();

  // Show document sizes
  const sampleOrder = await collection.findOne({});
  const sampleCustomer = await customers.findOne({});
  const orderSize = JSON.stringify(sampleOrder).length;
  const customerSize = JSON.stringify(sampleCustomer).length;

  console.log(`  Sample order doc size    : ~${orderSize} bytes`);
  console.log(`  Sample customer doc size : ~${customerSize} bytes`);
  console.log(`  Customer has: metadata.notes (200 chars), history (20 items)\n`);

  // WITHOUT $project — all fields flow through
  console.log("  --- WITHOUT $project: all fields flow through pipeline ---\n");
  console.log("  Pipeline: $match -> $group (all fields present)\n");

  const startNo = Date.now();
  await collection.aggregate([
    { $match: { status: "delivered" } },
    { $group: {
      _id: "$customerId",
      total: { $sum: "$totalAmount" },
      avgAmount: { $avg: "$totalAmount" },
      count: { $sum: 1 },
    }},
    { $sort: { total: -1 } },
    { $limit: 10 },
  ]).toArray();
  const timeNo = Date.now() - startNo;
  console.log(`    Time: ${timeNo} ms\n`);

  // WITH $project — strip to only needed fields
  console.log("  --- WITH $project: only needed fields ---\n");
  console.log("  Pipeline: $match -> $project(2 fields) -> $group\n");

  const startYes = Date.now();
  await collection.aggregate([
    { $match: { status: "delivered" } },
    { $project: { customerId: 1, totalAmount: 1, _id: 0 } },
    { $group: {
      _id: "$customerId",
      total: { $sum: "$totalAmount" },
      avgAmount: { $avg: "$totalAmount" },
      count: { $sum: 1 },
    }},
    { $sort: { total: -1 } },
    { $limit: 10 },
  ]).toArray();
  const timeYes = Date.now() - startYes;
  console.log(`    Time: ${timeYes} ms\n`);

  // Demonstrate with customers collection (bigger docs)
  subDivider();
  console.log("  BIGGER IMPACT: customers collection (large docs)\n");

  console.log("  --- $group WITHOUT $project (full 500+ byte docs) ---");
  const startBig = Date.now();
  await customers.aggregate([
    { $group: { _id: "$city", count: { $sum: 1 }, tiers: { $addToSet: "$tier" } } },
    { $sort: { count: -1 } },
  ]).toArray();
  const timeBig = Date.now() - startBig;
  console.log(`    Time: ${timeBig} ms`);

  console.log("\n  --- $group WITH $project (strip metadata first) ---");
  const startSmall = Date.now();
  await customers.aggregate([
    { $project: { city: 1, tier: 1, _id: 0 } },
    { $group: { _id: "$city", count: { $sum: 1 }, tiers: { $addToSet: "$tier" } } },
    { $sort: { count: -1 } },
  ]).toArray();
  const timeSmall = Date.now() - startSmall;
  console.log(`    Time: ${timeSmall} ms`);

  console.log(`\n  Full doc: ~${customerSize} bytes -> After $project: ~30 bytes`);
  console.log(`  ${Math.round(customerSize / 30)}x less data flowing through pipeline!`);

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  $project early = smaller docs = less memory in $group/$sort.");
  console.log("  Most impactful when docs have large embedded objects/arrays.");
}

// DEMO 15: Index usage in aggregation
async function demo15_agg_index(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 15: INDEX USAGE IN AGGREGATION PIPELINE");
  console.log("  Only the BEGINNING of the pipeline can use indexes");
  divider();

  try { await collection.dropIndex("status_1"); } catch {}
  try { await collection.dropIndex("status_1_orderDate_-1"); } catch {}

  // Case 1: $match first — uses index
  console.log("  --- Case 1: $match FIRST (can use index) ---\n");
  await collection.createIndex({ status: 1 });

  const e1 = await collection.aggregate([
    { $match: { status: "shipped" } },
    { $group: { _id: "$customerId", total: { $sum: "$totalAmount" } } },
  ]).explain("executionStats");

  printAggExplainStats("$match first:", e1);
  console.log("    -> $match at start = IXSCAN\n");

  // Case 2: $sort + $match — optimizer reorders
  console.log("  --- Case 2: $sort then $match (optimizer MAY reorder) ---\n");
  console.log("  Written:  $sort -> $match");
  console.log("  MongoDB:  $match -> $sort  (auto-reordered!)\n");

  await collection.createIndex({ status: 1, orderDate: -1 });

  const e2 = await collection.aggregate([
    { $sort: { orderDate: -1 } },
    { $match: { status: "shipped" } },
  ]).explain("executionStats");

  printAggExplainStats("Optimizer reorder:", e2);
  console.log("    -> Optimizer moved $match before $sort\n");

  // Case 3: $match after $unwind — CANNOT use index
  subDivider();
  console.log("  --- Case 3: $match AFTER $unwind (CANNOT use index) ---\n");
  console.log("  Pipeline: $unwind(tags) -> $match(tag value)");
  console.log("  After $unwind, documents are transformed = no index possible\n");

  const products = db.collection(COL_PRODUCTS);
  try { await products.dropIndex("tags_1"); } catch {}
  await products.createIndex({ tags: 1 });

  const e3bad = await products.aggregate([
    { $unwind: "$tags" },
    { $match: { tags: "electronics" } },
  ]).explain("executionStats");

  printAggExplainStats("$unwind THEN $match (BAD):", e3bad);
  console.log("    -> COLLSCAN! $unwind broke index usage\n");

  console.log("  --- FIX: $match BEFORE $unwind ---\n");

  const e3good = await products.aggregate([
    { $match: { tags: "electronics" } },
    { $unwind: "$tags" },
    { $match: { tags: "electronics" } },
  ]).explain("executionStats");

  printAggExplainStats("$match THEN $unwind (GOOD):", e3good);
  console.log("    -> IXSCAN! First $match uses index, second filters unwound");

  // Summary
  console.log("\n  +-------------------------------+----------+");
  console.log("  | Pipeline Pattern              | Index?   |");
  console.log("  +-------------------------------+----------+");
  console.log("  | $match -> ...                 | YES      |");
  console.log("  | $match -> $sort -> ...        | YES      |");
  console.log("  | $sort -> $match -> ...        | MAYBE*   |");
  console.log("  | $unwind -> $match -> ...      | NO       |");
  console.log("  | $group -> $match -> ...       | NO       |");
  console.log("  | $project -> $match -> ...     | MAYBE*   |");
  console.log("  +-------------------------------+----------+");
  console.log("  * Optimizer may reorder these automatically");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Only the first $match/$sort can use indexes.");
  console.log("  After $unwind/$group/$lookup, indexes are useless.");
}

// DEMO 16: $lookup performance
async function demo16_lookup_performance(db) {
  const orders = db.collection(COL_ORDERS);
  const customers = db.collection(COL_CUSTOMERS);
  divider();
  console.log("  DEMO 16: $lookup PERFORMANCE CONCERNS");
  console.log("  $lookup = join. Every doc triggers a sub-query.");
  divider();

  // Ensure customers._id has default index (always exists)
  console.log("  customers._id already indexed (default).\n");

  // BAD: $lookup ALL orders, then filter
  console.log("  --- BAD: $lookup ALL orders first, filter later ---\n");
  console.log("  Pipeline: $limit(1000) -> $lookup -> $match\n");

  const startBad = Date.now();
  const badLookup = await orders.aggregate([
    { $limit: 1000 },
    { $lookup: {
      from: COL_CUSTOMERS,
      localField: "customerId",
      foreignField: "_id",
      as: "customer",
    }},
    { $unwind: "$customer" },
    { $match: { "customer.tier": "platinum" } },
  ]).toArray();
  const timeBad = Date.now() - startBad;

  console.log(`    Time             : ${timeBad} ms`);
  console.log(`    Lookups executed : 1000 (ALL docs)`);
  console.log(`    Results          : ${badLookup.length} platinum orders\n`);

  // GOOD: $match first, reduce docs, THEN $lookup
  console.log("  --- GOOD: $match first, then $lookup only what's needed ---\n");
  console.log('  Pipeline: $match(status) -> $limit(1000) -> $lookup -> $match\n');

  const startGood = Date.now();
  const goodLookup = await orders.aggregate([
    { $match: { status: "shipped" } },
    { $limit: 1000 },
    { $lookup: {
      from: COL_CUSTOMERS,
      localField: "customerId",
      foreignField: "_id",
      as: "customer",
    }},
    { $unwind: "$customer" },
    { $match: { "customer.tier": "platinum" } },
  ]).toArray();
  const timeGood = Date.now() - startGood;

  console.log(`    Time             : ${timeGood} ms`);
  console.log(`    Lookups executed : 1000 (pre-filtered)`);
  console.log(`    Results          : ${goodLookup.length} platinum+shipped orders\n`);

  // BEST: Use pipeline syntax with $project inside lookup
  subDivider();
  console.log("  BEST: Pipeline $lookup with inner $project\n");
  console.log("  Fetches only needed fields from foreign collection\n");

  const startBest = Date.now();
  const bestLookup = await orders.aggregate([
    { $match: { status: "shipped" } },
    { $limit: 1000 },
    { $lookup: {
      from: COL_CUSTOMERS,
      let: { custId: "$customerId" },
      pipeline: [
        { $match: { $expr: { $eq: ["$_id", "$$custId"] } } },
        { $project: { name: 1, tier: 1, city: 1, _id: 0 } },
      ],
      as: "customer",
    }},
    { $unwind: "$customer" },
    { $match: { "customer.tier": "platinum" } },
  ]).toArray();
  const timeBest = Date.now() - startBest;

  console.log(`    Time             : ${timeBest} ms`);
  console.log(`    Results          : ${bestLookup.length}`);
  console.log("    Inner $project   : only name, tier, city (no metadata!)\n");

  // Comparison
  console.log("  +---------------------+-----------+-----------+-----------+");
  console.log("  | Approach            | BAD       | GOOD      | BEST      |");
  console.log("  +---------------------+-----------+-----------+-----------+");
  console.log(`  | Time                | ${(timeBad + " ms").padEnd(9)} | ${(timeGood + " ms").padEnd(9)} | ${(timeBest + " ms").padEnd(9)} |`);
  console.log("  | $match before?      | NO        | YES       | YES       |");
  console.log("  | Inner $project?     | NO        | NO        | YES       |");
  console.log("  | Foreign data size   | FULL      | FULL      | MINIMAL   |");
  console.log("  +---------------------+-----------+-----------+-----------+");

  // foreignField index importance
  subDivider();
  console.log("  IMPORTANT: foreignField MUST be indexed!\n");
  console.log("  In this demo, foreignField is _id (auto-indexed).");
  console.log("  If foreignField were 'accountNumber' instead:");
  console.log("    -> Without index: 1000 lookups x COLLSCAN = DISASTER");
  console.log("    -> With index:    1000 lookups x IXSCAN = fast\n");
  console.log("  ALWAYS: db.foreignCollection.createIndex({ foreignField: 1 })");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  $match BEFORE $lookup = fewer lookups.");
  console.log("  Pipeline $lookup with inner $project = less data transferred.");
  console.log("  ALWAYS index the foreignField in the foreign collection.");
}

// DEMO 17: $unwind vs array operators
async function demo17_unwind_vs_operators(db) {
  const products = db.collection(COL_PRODUCTS);
  divider();
  console.log("  DEMO 17: $unwind vs ARRAY OPERATORS");
  console.log("  $unwind explodes arrays. Array operators avoid it.");
  divider();

  // Show the explosion
  const totalDocs = await products.countDocuments();
  const sample = await products.findOne({});
  console.log(`  Total products    : ${totalDocs}`);
  console.log(`  Sample tags       : [${sample.tags.join(", ")}]`);
  console.log(`  Tags per product  : 1-4\n`);

  // Count total after unwind
  const unwoundCount = await products.aggregate([
    { $unwind: "$tags" },
    { $count: "total" },
  ]).toArray();

  console.log(`  After $unwind     : ${unwoundCount[0]?.total || "?"} documents!`);
  console.log(`  Expansion factor  : ${(unwoundCount[0]?.total / totalDocs).toFixed(1)}x\n`);

  // USE CASE 1: Count array elements
  subDivider();
  console.log("  USE CASE 1: Count tags per product\n");

  console.log("  --- BAD: $unwind + $group ---");
  const start1bad = Date.now();
  await products.aggregate([
    { $unwind: "$tags" },
    { $group: { _id: "$_id", tagCount: { $sum: 1 } } },
    { $limit: 5 },
  ]).toArray();
  const time1bad = Date.now() - start1bad;
  console.log(`    Time: ${time1bad} ms (processed ${unwoundCount[0]?.total} unwound docs)\n`);

  console.log("  --- GOOD: $size operator ---");
  const start1good = Date.now();
  const sizeResult = await products.aggregate([
    { $project: { name: 1, tagCount: { $size: "$tags" } } },
    { $limit: 5 },
  ]).toArray();
  const time1good = Date.now() - start1good;
  console.log(`    Time: ${time1good} ms (no unwind needed!)`);
  sizeResult.forEach(r => console.log(`      ${r.name}: ${r.tagCount} tags`));

  // USE CASE 2: Filter array elements
  console.log("");
  subDivider();
  console.log('  USE CASE 2: Find products with tag "electronics"\n');

  console.log("  --- BAD: $unwind + $match ---");
  const start2bad = Date.now();
  const unwindMatch = await products.aggregate([
    { $unwind: "$tags" },
    { $match: { tags: "electronics" } },
    { $group: { _id: "$_id", name: { $first: "$name" }, price: { $first: "$price" } } },
    { $limit: 5 },
  ]).toArray();
  const time2bad = Date.now() - start2bad;
  console.log(`    Time: ${time2bad} ms | Results: ${unwindMatch.length}\n`);

  console.log("  --- GOOD: $match directly (works on arrays!) ---");
  const start2good = Date.now();
  const directMatch = await products.aggregate([
    { $match: { tags: "electronics" } },
    { $project: { name: 1, price: 1 } },
    { $limit: 5 },
  ]).toArray();
  const time2good = Date.now() - start2good;
  console.log(`    Time: ${time2good} ms | Results: ${directMatch.length}`);
  console.log("    -> $match on arrays works WITHOUT $unwind!\n");

  // USE CASE 3: Sum values from array
  subDivider();
  console.log("  USE CASE 3: Calculate with array data\n");

  console.log("  --- BAD: $unwind + $group to sum ---");
  const start3bad = Date.now();
  await products.aggregate([
    { $match: { tags: "electronics" } },
    { $unwind: "$tags" },
    { $group: { _id: "$tags", avgPrice: { $avg: "$price" }, count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 5 },
  ]).toArray();
  const time3bad = Date.now() - start3bad;
  console.log(`    Time: ${time3bad} ms (unwind then regroup)\n`);

  console.log("  --- NOTE: $unwind IS needed here ---");
  console.log("    When you need to GROUP BY array elements,");
  console.log("    $unwind is necessary. But pre-filter with $match!\n");

  // Summary table
  console.log("  +--------------------------+---------------------+--------------------+");
  console.log("  | Task                     | BAD ($unwind)       | GOOD (operator)    |");
  console.log("  +--------------------------+---------------------+--------------------+");
  console.log("  | Count array elements     | $unwind + $group    | $size              |");
  console.log("  | Filter by array value    | $unwind + $match    | $match directly    |");
  console.log("  | Get subset of array      | $unwind + $match    | $filter            |");
  console.log("  | Sum array values         | $unwind + $group    | $sum on array      |");
  console.log("  | Check if element exists  | $unwind + $match    | $in / $elemMatch   |");
  console.log("  | Group BY array elements  | $unwind + $group    | $unwind (needed!)  |");
  console.log("  +--------------------------+---------------------+--------------------+");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  $unwind creates N docs per array element = memory explosion.");
  console.log("  Use $size, $filter, $sum, $match on arrays when possible.");
  console.log("  $unwind is only needed when grouping BY array element values.");
}

// DEMO 18: Aggregation explain vs find explain
async function demo18_agg_explain(db) {
  const collection = db.collection(COL_ORDERS);
  divider();
  console.log("  DEMO 18: AGGREGATION explain() vs find() explain()");
  console.log("  Different structures, same goal: understand performance");
  divider();

  try { await collection.dropIndex("status_1"); } catch {}
  await collection.createIndex({ status: 1 });
  await collection.createIndex({ customerId: 1 });

  // FIND explain
  console.log("  --- find().explain() ---\n");
  const findExplain = await collection
    .find({ customerId: "CUST_0042" })
    .explain("executionStats");

  const findStats = findExplain.executionStats;
  console.log("  Structure: FLAT (easy to read)\n");
  console.log(`    executionTimeMillis : ${findStats.executionTimeMillis}`);
  console.log(`    totalKeysExamined   : ${findStats.totalKeysExamined}`);
  console.log(`    totalDocsExamined   : ${findStats.totalDocsExamined}`);
  console.log(`    nReturned           : ${findStats.nReturned}`);
  console.log(`    winningPlan.stage   : ${findExplain.queryPlanner.winningPlan.stage}`);

  // AGG explain
  console.log("\n  --- aggregate().explain() ---\n");
  const aggExplain = await collection.aggregate([
    { $match: { status: "shipped" } },
    { $group: { _id: "$customerId", total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $limit: 10 },
  ]).explain("executionStats");

  console.log("  Structure: NESTED stages array (or flat in MongoDB 8.x)\n");

  // Try to print stages if available
  const stages = aggExplain.stages;
  if (stages) {
    stages.forEach((stage, i) => {
      const stageKeys = Object.keys(stage);
      const stageName = stageKeys[0];

      if (stageName === "$cursor") {
        const cursor = stage.$cursor;
        const es = cursor.executionStats;
        const scanStage = getDeepestScanStage(es.executionStages);
        console.log(`    Stage ${i}: $cursor (data fetching)`);
        console.log(`      scanType         : ${scanStage?.stage || "unknown"}`);
        console.log(`      executionTime    : ${es.executionTimeMillis} ms`);
        console.log(`      keysExamined     : ${es.totalKeysExamined}`);
        console.log(`      docsExamined     : ${es.totalDocsExamined}`);
        console.log(`      nReturned        : ${es.nReturned}`);
      } else {
        console.log(`    Stage ${i}: ${stageName}`);
        if (stage[stageName]?.sortPattern) {
          console.log(`      sortPattern      : ${JSON.stringify(stage[stageName].sortPattern)}`);
        }
        if (stage[stageName]?.limitAmount) {
          console.log(`      limitAmount      : ${stage[stageName].limitAmount}`);
        }
      }
    });
  } else {
    // MongoDB 8.x flat format
    console.log("    MongoDB 8.x uses flat explain format for simple pipelines.");
    printAggExplainStats("Aggregation stats:", aggExplain);
  }

  // The 100MB memory limit
  subDivider();
  console.log("\n  THE 100MB MEMORY LIMIT\n");
  console.log("  Each $sort and $group has a 100MB memory limit.");
  console.log("  If exceeded, the pipeline FAILS unless you set:\n");
  console.log("    db.orders.aggregate([ ... ], { allowDiskUse: true })\n");
  console.log("  This lets MongoDB spill to disk (slower but won't crash).\n");

  // $sort + $limit optimization
  subDivider();
  console.log("\n  $sort + $limit OPTIMIZATION\n");
  console.log("  When MongoDB sees $sort followed by $limit,");
  console.log("  it combines them into a TOP-N sort.\n");

  console.log("  --- $sort all 100k docs ---");
  const startAll = Date.now();
  await collection.aggregate([
    { $match: { status: "shipped" } },
    { $sort: { totalAmount: -1 } },
  ]).toArray();
  const timeAll = Date.now() - startAll;
  console.log(`    Time: ${timeAll} ms (sorts everything)\n`);

  console.log("  --- $sort + $limit 10 (top-N optimization) ---");
  const startLimit = Date.now();
  await collection.aggregate([
    { $match: { status: "shipped" } },
    { $sort: { totalAmount: -1 } },
    { $limit: 10 },
  ]).toArray();
  const timeLimit = Date.now() - startLimit;
  console.log(`    Time: ${timeLimit} ms (only tracks top 10)`);
  console.log("    -> MongoDB keeps a heap of 10 items, not full sort!\n");

  // Comparison table
  console.log("  +----------------------------+------------------+------------------+");
  console.log("  | Feature                    | find().explain() | agg.explain()    |");
  console.log("  +----------------------------+------------------+------------------+");
  console.log("  | Structure                  | Flat object      | Stages array     |");
  console.log("  | Shows index usage          | Direct           | In $cursor stage |");
  console.log("  | Stage-by-stage stats       | No               | Yes              |");
  console.log("  | Memory/disk usage          | No               | Yes              |");
  console.log("  | winningPlan                | Top-level        | Inside $cursor   |");
  console.log("  | rejectedPlans              | Yes              | Yes              |");
  console.log("  +----------------------------+------------------+------------------+");

  divider();
  console.log("  KEY TAKEAWAY:");
  console.log("  Aggregation explain nests index info inside $cursor stage.");
  console.log("  Always check: scan type, 100MB limit, $sort+$limit optimization.");
  console.log("  Use { allowDiskUse: true } for large aggregations.");
}

// DEMO 11: List all indexes
async function demo11_list_indexes(db) {
  divider();
  console.log("  ALL INDEXES ACROSS COLLECTIONS");
  divider();

  const collections = [COL_ORDERS, COL_PRODUCTS, COL_USERS, COL_SESSIONS, COL_CUSTOMERS];
  for (const colName of collections) {
    const col = db.collection(colName);
    const indexes = await col.indexes();
    console.log(`  [${colName}] (${indexes.length} indexes)`);
    indexes.forEach((idx) => {
      let extra = "";
      if (idx.sparse) extra += " [SPARSE]";
      if (idx.expireAfterSeconds !== undefined) extra += ` [TTL: ${idx.expireAfterSeconds}s]`;
      if (idx.partialFilterExpression) extra += ` [PARTIAL: ${JSON.stringify(idx.partialFilterExpression)}]`;
      console.log(`    * ${idx.name.padEnd(35)} -> ${JSON.stringify(idx.key)}${extra}`);
    });
    console.log("");
  }
}

// DEMO 12: Cleanup
async function demo12_cleanup(db) {
  divider();
  console.log("  CLEANUP: Dropping all custom indexes...\n");
  const collections = [COL_ORDERS, COL_PRODUCTS, COL_USERS, COL_SESSIONS, COL_CUSTOMERS];
  for (const colName of collections) {
    await db.collection(colName).dropIndexes();
    console.log(`  [OK] ${colName} - indexes dropped`);
  }
  divider();
}

// ─── MAIN MENU ─────────────────────────────────────────────────
async function main() {
  const client = new MongoClient(MONGO_URI);

  try {
    await client.connect();
    console.log("\n  Connected to MongoDB!\n");

    const db = client.db(DB_NAME);
    await seedAll(db);

    let running = true;
    while (running) {
      console.log("\n+=========================================================+");
      console.log("|          MongoDB Query & Index Demo Lab                  |");
      console.log("+=========================================================+");
      console.log("|                                                          |");
      console.log("|  PART 1: Query Execution Basics                          |");
      console.log("|  ----------------------------------                      |");
      console.log("|  1.  COLLSCAN vs IXSCAN                                 |");
      console.log("|  2.  Compound Index & Prefix Rule                        |");
      console.log("|  3.  Covered Query (Index-Only)                          |");
      console.log("|                                                          |");
      console.log("|  PART 2: Index Types & Strategy                          |");
      console.log("|  ----------------------------------                      |");
      console.log("|  4.  Single-Field Index                                  |");
      console.log("|  5.  Multikey Index (Arrays)                             |");
      console.log("|  6.  Index Selectivity                                   |");
      console.log("|  7.  Sparse vs Partial Indexes                           |");
      console.log("|  8.  TTL Index (Time-To-Live)                            |");
      console.log("|  9.  ESR Rule (Equality -> Sort -> Range)                |");
      console.log("|                                                          |");
      console.log("|  PART 3: Query Analysis                                  |");
      console.log("|  ----------------------------------                      |");
      console.log("|  10. explain() & Query Analysis (Red Flags)              |");
      console.log("|                                                          |");
      console.log("|  PART 4: Aggregation Optimization                        |");
      console.log("|  ----------------------------------                      |");
      console.log("|  13. $match as early as possible                         |");
      console.log("|  14. $project to reduce payload                          |");
      console.log("|  15. Index usage in aggregation                          |");
      console.log("|  16. $lookup performance                                 |");
      console.log("|  17. $unwind vs array operators                          |");
      console.log("|  18. Aggregation explain vs find explain                 |");
      console.log("|                                                          |");
      console.log("|  TOOLS                                                   |");
      console.log("|  -----                                                   |");
      console.log("|  11. List all indexes (all collections)                  |");
      console.log("|  12. Cleanup (drop all indexes)                          |");
      console.log("|  19. Re-seed all data                                    |");
      console.log("|  0.  Exit                                                |");
      console.log("|                                                          |");
      console.log("+=========================================================+");

      const choice = await ask("\n  Choose a demo (0-19): ");

      switch (choice.trim()) {
        case "1": await demo1_collscan_vs_ixscan(db); break;
        case "2": await demo2_compound_index(db); break;
        case "3": await demo3_covered_query(db); break;
        case "4": await demo4_single_field(db); break;
        case "5": await demo5_multikey(db); break;
        case "6": await demo6_selectivity(db); break;
        case "7": await demo7_sparse_partial(db); break;
        case "8": await demo8_ttl(db); break;
        case "9": await demo9_esr_rule(db); break;
        case "10": await demo10_explain_analysis(db); break;
        case "11": await demo11_list_indexes(db); break;
        case "12": await demo12_cleanup(db); break;
        case "13": await demo13_match_early(db); break;
        case "14": await demo14_project_payload(db); break;
        case "15": await demo15_agg_index(db); break;
        case "16": await demo16_lookup_performance(db); break;
        case "17": await demo17_unwind_vs_operators(db); break;
        case "18": await demo18_agg_explain(db); break;
        case "19":
          const cols = [COL_ORDERS, COL_PRODUCTS, COL_USERS, COL_SESSIONS, COL_CUSTOMERS];
          for (const c of cols) await db.collection(c).deleteMany({});
          await seedAll(db);
          break;
        case "0": running = false; break;
        default: console.log("  Invalid choice. Try again.");
      }
    }
  } catch (err) {
    console.error("\n  ERROR:", err.message);
    console.error("  Make sure MongoDB is running on localhost:27017");
  } finally {
    await client.close();
    rl.close();
    console.log("\n  Goodbye!\n");
  }
}

main();
