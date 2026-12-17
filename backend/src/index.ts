import "dotenv/config";
import express, {
	type Request,
	type Response,
	type NextFunction,
} from "express";
import cors from "cors";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
const app = express();
const PORT = Number(process.env.PORT || 4100);
const isProduction = process.env.NODE_ENV === "production";
const SECRET = process.env.JWT_SECRET || (isProduction ? "" : "local-development-only-secret-change-before-deploy");
if (isProduction && SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters in production.");
}
const configuredDataDir = process.env.DATA_DIR || "";
if (isProduction && (!configuredDataDir || !path.isAbsolute(configuredDataDir))) {
  throw new Error("DATA_DIR must point to an absolute path on the Akiles persistent Render disk.");
}
const DB_DIR = path.resolve(configuredDataDir || "./data");
fs.mkdirSync(DB_DIR, { recursive: true });
const dbPath = path.join(DB_DIR, "akiles.sqlite");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
app.set("trust proxy", isProduction ? 1 : false);

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173").split(",").map((value) => value.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    // Native clients and server-to-server requests may not send an Origin.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS."));
  },
  credentials: false,
}));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isProduction) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});
app.use(express.json({ limit: "256kb" }));

// Small in-process fixed-window limiter. This is appropriate for the current
// single-instance deployment; move to a shared store if Akiles is horizontally scaled.
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || req.socket.remoteAddress || "unknown"}:${req.path}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: "Too many requests. Please try again later." });
    }
    if (rateBuckets.size > 5000) {
      for (const [entry, value] of rateBuckets) if (value.resetAt <= now) rateBuckets.delete(entry);
    }
    next();
  };
}
const authRateLimit = rateLimit(10, 15 * 60 * 1000);
const writeRateLimit = rateLimit(60, 60 * 1000);
db.exec(
	`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,discipline TEXT DEFAULT 'Boxing',weight_class TEXT DEFAULT '',location TEXT DEFAULT '',bio TEXT DEFAULT '');CREATE TABLE IF NOT EXISTS workouts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,category TEXT NOT NULL,log_date TEXT NOT NULL,duration INTEGER NOT NULL,sets INTEGER,reps INTEGER,rounds INTEGER,rpe REAL NOT NULL,notes TEXT DEFAULT '',completed INTEGER NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts(user_id,log_date);CREATE TABLE IF NOT EXISTS coaches(id TEXT PRIMARY KEY,kyron_id TEXT UNIQUE,name TEXT NOT NULL,discipline TEXT NOT NULL,location TEXT DEFAULT '',experience INTEGER DEFAULT 0,bio TEXT DEFAULT '',specialties TEXT DEFAULT '',mode TEXT DEFAULT 'Hybrid',verified INTEGER DEFAULT 0,rate INTEGER DEFAULT 0,source TEXT DEFAULT 'local',updated_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS coach_requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,coach_id TEXT NOT NULL,coach_name TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',message TEXT DEFAULT '',goals TEXT DEFAULT '',mode TEXT DEFAULT 'In person',created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS appointments(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,coach_id TEXT NOT NULL,coach_name TEXT NOT NULL,date TEXT NOT NULL,time TEXT NOT NULL,mode TEXT NOT NULL,message TEXT DEFAULT '',status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,coach_id TEXT NOT NULL,coach_name TEXT NOT NULL,message TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS athlete_passport_profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,headline TEXT NOT NULL DEFAULT '',career_goal TEXT NOT NULL DEFAULT '',pathways_json TEXT NOT NULL DEFAULT '[]',biography TEXT NOT NULL DEFAULT '',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS athlete_passport_records(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,record_type TEXT NOT NULL CHECK(record_type IN ('qualification','certification','achievement','competition','experience','milestone','other')),title TEXT NOT NULL,issuer TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',issued_on TEXT,evidence_url TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);CREATE INDEX IF NOT EXISTS idx_athlete_passport_records_owner ON athlete_passport_records(user_id,created_at DESC);CREATE TABLE IF NOT EXISTS athlete_passport_shares(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient_name TEXT NOT NULL,recipient_type TEXT NOT NULL CHECK(recipient_type IN ('arete','institute','partner','other')),token_hash TEXT NOT NULL UNIQUE,scopes_json TEXT NOT NULL,expires_at TEXT NOT NULL,revoked_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);CREATE TABLE IF NOT EXISTS athlete_passport_share_access(id TEXT PRIMARY KEY,share_id TEXT NOT NULL REFERENCES athlete_passport_shares(id) ON DELETE CASCADE,accessed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,requester TEXT NOT NULL DEFAULT '');`,
);
// Additive roadmap storage; does not alter or delete existing Passport records.
db.exec(`CREATE TABLE IF NOT EXISTS athlete_passport_roadmaps (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 goal_key TEXT NOT NULL,
 start_checkpoint TEXT NOT NULL,
 progress_json TEXT NOT NULL DEFAULT '{}',
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);`);
type Authed = Request & { userId?: string };

function auth(req: Authed, res: Response, next: NextFunction) {
	const header = req.headers.authorization || "";

	try {
		if (!header.startsWith("Bearer ")) {
			throw new Error("Missing bearer token");
		}

		const payload = jwt.verify(header.slice(7), SECRET) as { sub?: string };
		if (!payload.sub) {
			throw new Error("Invalid token subject");
		}

		const existingUser = db
			.prepare("SELECT id FROM users WHERE id = ?")
			.get(payload.sub) as { id: string } | undefined;

		if (!existingUser) {
      console.error("Akiles token subject is absent from the configured SQLite database. Check DATA_DIR and persistent disk attachment.");
			return res.status(401).json({
				error: "This session belongs to an account that is not present in the active Akiles database. Please sign in again; if this repeats, contact support so the database attachment can be checked.",
			});
		}

		req.userId = existingUser.id;
		next();
	} catch {
		return res.status(401).json({
			error: "Session expired or account not found. Please sign in again.",
		});
	}
}
function issue(userId: string) {
	return jwt.sign({ sub: userId }, SECRET, { expiresIn: "14d" });
}
type UserSummary = {
	id: string;
	name: string;
	email: string;
	profile: {
		discipline: string;
		weightClass: string;
		location: string;
		bio: string;
	};
};

function userSummary(id: string): UserSummary {
	const user = db
		.prepare("SELECT id, name, email FROM users WHERE id = ?")
		.get(id) as { id: string; name: string; email: string } | undefined;

	// auth() checks this too, but keep the helper safe for every caller.
	if (!user) {
		throw new Error("Account not found. Please register again.");
	}

	const profile = db
		.prepare(
			`SELECT
      discipline,
      weight_class AS weightClass,
      location,
      bio
     FROM profiles
     WHERE user_id = ?`,
		)
		.get(id) as UserSummary["profile"] | undefined;

	return {
		...user,
		profile: profile || {
			discipline: "Boxing",
			weightClass: "",
			location: "",
			bio: "",
		},
	};
}

app.get("/api/health", (_req, res) =>
  res.json({
    status: "ok",
    service: "akiles-athlete-api",
    database: "sqlite",
    databaseReady: Boolean(db.prepare("SELECT 1").get()),
    persistentStorageConfigured: !isProduction || Boolean(configuredDataDir),
  }),
);
app.post("/api/auth/register", authRateLimit, async (req, res) => {
	const { name, email, password } = req.body || {};
	if (
		typeof name !== "string" ||
		name.trim().length < 2 ||
		typeof email !== "string" ||
		!/^\S+@\S+\.\S+$/.test(email) ||
		typeof password !== "string" ||
		password.length < 8
	)
		return res.status(400).json({
			error:
				"Enter your name, a valid email and a password of at least 8 characters.",
		});
	try {
		const id = randomUUID();
		const hash = await bcrypt.hash(password, 12);
		db.prepare(
			"INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)",
		).run(id, name.trim(), email.trim().toLowerCase(), hash);
		db.prepare("INSERT INTO profiles(user_id) VALUES(?)").run(id);
		return res.status(201).json({ token: issue(id), user: userSummary(id) });
	} catch (e: any) {
		return res.status(409).json({
			error:
				e.code === "SQLITE_CONSTRAINT_UNIQUE"
					? "An account with this email already exists."
					: "Could not create account.",
		});
	}
});
app.post("/api/auth/login", authRateLimit, async (req, res) => {
	const { email, password } = req.body || {};
	const u = db
		.prepare("SELECT * FROM users WHERE email=?")
		.get(String(email || "").trim().toLowerCase()) as any;
	if (!u || !(await bcrypt.compare(String(password || ""), u.password_hash)))
		return res.status(401).json({ error: "Email or password is incorrect." });
	res.json({ token: issue(u.id), user: userSummary(u.id) });
});
app.get("/api/auth/me", auth, (req: Authed, res) => {
	const user = userSummary(req.userId!);
	if (!user)
		return res
			.status(401)
			.json({ error: "Account not found. Please register again." });
	res.json({ user });
});
app.get("/api/profile", auth, (req: Authed, res) =>
	res.json({ profile: userSummary(req.userId!).profile }),
);
app.put("/api/profile", auth, writeRateLimit, (req: Authed, res) => {
	const { name, discipline, weightClass, location, bio } = req.body || {};
	if (typeof name !== "string" || name.trim().length < 2)
		return res
			.status(400)
			.json({ error: "Name must contain at least 2 characters." });
	db.prepare("UPDATE users SET name=? WHERE id=?").run(name.trim(), req.userId);
	db.prepare(
		"UPDATE profiles SET discipline=?,weight_class=?,location=?,bio=? WHERE user_id=?",
	).run(
		String(discipline || "Boxing").slice(0, 60),
		String(weightClass || "").slice(0, 80),
		String(location || "").slice(0, 120),
		String(bio || "").slice(0, 1000),
		req.userId,
	);
	res.json({ profile: userSummary(req.userId!).profile });
});
app.get("/api/workouts", auth, async (req: Authed, res) => {
	let syncStatus: "ok" | "not_configured" | "failed" = "not_configured";
	let syncError = "";
	const email = userSummary(req.userId!).email.toLowerCase();
	// Pull coach-completed sessions from Kyron. Kyron is the source of truth;
	// the prefixed ID makes repeated polling idempotent and avoids manual-log collisions.
	if (KYRON_URL && INTEGRATION_KEY) {
		try {
			const assigned = await kyron(
				`/assigned-workouts?email=${encodeURIComponent(email)}`,
			);
			const completed = (assigned.workouts || []).filter(
				(w: any) => w && w.completed === true,
			);
			const insert = db.prepare(`INSERT INTO workouts
        (id,user_id,title,category,log_date,duration,sets,reps,rounds,rpe,notes,completed)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,1)
        ON CONFLICT(id) DO UPDATE SET rpe=excluded.rpe, notes=excluded.notes, completed=1`);
			const sync = db.transaction((items: any[]) => {
				for (const w of items) {
					const date = /^\d{4}-\d{2}-\d{2}$/.test(String(w.date || ""))
						? String(w.date)
						: String(w.completedAt || new Date().toISOString()).slice(0, 10);
					insert.run(
						`kyron-${String(w.id)}`,
						req.userId,
						String(w.title || "Coach-assigned workout").slice(0, 120),
						String(w.type || w.category || "Training").slice(0, 60),
						date,
						Math.max(0, Number(w.duration) || 0),
						w.sets ?? null,
						w.reps ?? null,
						w.rounds ?? null,
						Math.min(10, Math.max(1, Number(w.athleteRpe ?? w.rpe) || 5)),
						String(w.notes || "").slice(0, 2000),
					);
				}
			});
			sync(completed);
			syncStatus = "ok";
		} catch (error) {
			syncStatus = "failed";
			syncError =
				error instanceof Error ? error.message : "Unknown Kyron sync error";
			console.error("Could not pull completed Kyron workouts:", error);
		}
	}
	const rows = db
		.prepare(
			"SELECT id,title,category,log_date AS date,duration,sets,reps,rounds,rpe,notes,completed FROM workouts WHERE user_id=? ORDER BY log_date DESC,created_at DESC",
		)
		.all(req.userId);
	res.json({ workouts: rows, syncStatus, ...(syncError ? { syncError } : {}) });
});

// Coach-assigned sessions are returned separately from completed training history.
app.get("/api/assigned-workouts", auth, async (req: Authed, res) => {
	if (!KYRON_URL || !INTEGRATION_KEY) {
		return res.json({ workouts: [], syncStatus: "not_configured" });
	}
	try {
		const email = userSummary(req.userId!).email.toLowerCase();
		const assigned = await kyron(
			`/assigned-workouts?email=${encodeURIComponent(email)}`,
		);
		const workouts = (assigned.workouts || []).map((w: any) => ({
			id: String(w.id),
			title: String(w.title || "Coach-assigned workout"),
			category: String(w.type || w.category || "Training"),
			date: String(w.date || ""),
			time: String(w.time || ""),
			duration: Number(w.duration) || 0,
			sets: w.sets ?? null,
			reps: w.reps ?? null,
			rounds: w.rounds ?? null,
			notes: String(w.notes || ""),
			completed: Boolean(w.completed),
			rpe: w.athleteRpe == null ? null : Number(w.athleteRpe),
			campId: w.campId || null,
		}));
		res.json({ workouts, syncStatus: "ok" });
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Could not load coach-assigned workouts.";
		console.error("Could not load assigned Kyron workouts:", message);
		res.status(502).json({ error: message, syncStatus: "failed" });
	}
});
app.post("/api/workouts", auth, writeRateLimit, (req: Authed, res) => {
	const b = req.body || {};
	if (
		typeof b.title !== "string" ||
		!b.title.trim() ||
		typeof b.category !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(b.date) ||
		!Number.isInteger(Number(b.duration)) ||
		Number(b.duration) < 1 ||
		Number(b.duration) > 600 ||
		!Number.isFinite(Number(b.rpe)) ||
		Number(b.rpe) < 1 ||
		Number(b.rpe) > 10
	)
		return res.status(400).json({
			error:
				"Provide a title, discipline, valid date, duration and RPE from 1 to 10.",
		});
	const id = randomUUID();
	db.prepare(
		"INSERT INTO workouts(id,user_id,title,category,log_date,duration,sets,reps,rounds,rpe,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
	).run(
		id,
		req.userId,
		b.title.trim().slice(0, 120),
		b.category.slice(0, 60),
		b.date,
		Number(b.duration),
		b.sets ? Number(b.sets) : null,
		b.reps ? Number(b.reps) : null,
		b.rounds ? Number(b.rounds) : null,
		Number(b.rpe),
		String(b.notes || "").slice(0, 2000),
	);
	if (KYRON_URL && INTEGRATION_KEY) {
		void kyron(
			`/relationship?email=${encodeURIComponent(userSummary(req.userId!).email)}`,
		)
			.then((result: any) => {
				if (result.relationship?.relationshipId)
					return kyron("/workout-completions", {
						method: "POST",
						body: JSON.stringify({
							relationshipId: result.relationship.relationshipId,
							athleteId: result.relationship.athleteId,
							athleteEmail: userSummary(req.userId!).email,
							workout: {
								id,
								title: b.title,
								category: b.category,
								date: b.date,
								duration: Number(b.duration),
								sets: b.sets,
								reps: b.reps,
								rounds: b.rounds,
								rpe: Number(b.rpe),
								notes: b.notes,
							},
						}),
					});
			})
			.catch((e) => console.error("Workout sync to Kyron failed:", e));
	}
	res.status(201).json({ id });
});
app.delete("/api/workouts/:id", auth, writeRateLimit, (req: Authed, res) => {
	const result = db
		.prepare("DELETE FROM workouts WHERE id=? AND user_id=?")
		.run(req.params.id, req.userId);
	if (!result.changes)
		return res.status(404).json({ error: "Workout not found." });
	res.json({ success: true });
});
// Kyron is the source of truth for coach profiles, invitations and active relationships.
const KYRON_URL = (process.env.KYRON_API_URL || "").replace(/\/$/, "");
const INTEGRATION_KEY = process.env.AKILES_INTEGRATION_KEY || "";
async function kyron(pathname: string, init: RequestInit = {}) {
	if (!KYRON_URL || !INTEGRATION_KEY)
		throw new Error("Kyron integration is not configured.");
	const response = await fetch(`${KYRON_URL}/api/integrations${pathname}`, {
		 signal: AbortSignal.timeout(10000),
		...init,
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${INTEGRATION_KEY}`,
			...(init.headers || {}),
		},
	});
	const data: any = await response.json().catch(() => ({}));
	if (!response.ok)
		throw new Error(data.error || `Kyron API returned ${response.status}.`);
	return data;
}

function passportSnapshot(userId: string) {
 const user = userSummary(userId);
 const p = db.prepare("SELECT headline,career_goal AS careerGoal,pathways_json AS pathwaysJson,biography FROM athlete_passport_profiles WHERE user_id=?").get(userId) as any;
 const records = db.prepare("SELECT id,record_type AS type,title,issuer,description,issued_on AS issuedOn,created_at AS createdAt FROM athlete_passport_records WHERE user_id=? ORDER BY created_at DESC").all(userId);
 const r = db.prepare("SELECT goal_key AS goal,start_checkpoint AS startCheckpoint,progress_json AS progressJson,updated_at AS updatedAt FROM athlete_passport_roadmaps WHERE user_id=?").get(userId) as any;
 const profile={headline:p?.headline||"",careerGoal:p?.careerGoal||"",pathways:p?JSON.parse(p.pathwaysJson):[],biography:p?.biography||""};
 const roadmap=r?{goal:r.goal,startCheckpoint:r.startCheckpoint,progress:JSON.parse(r.progressJson),updatedAt:r.updatedAt}:{goal:null,startCheckpoint:null,progress:{}};
 return { athleteName:user.name, athleteProfile:{name:user.name,email:user.email,...(user.profile||{})}, profile, roadmap, records };
}
async function syncPassportToKyron(userId: string) {
 if (!KYRON_URL || !INTEGRATION_KEY) return;
 const snapshot=passportSnapshot(userId);
 const email=userSummary(userId).email.toLowerCase();
 const rel=await kyron(`/relationship?email=${encodeURIComponent(email)}`);
 if (!rel.relationship?.athleteId) return;
 await kyron("/athlete-passports",{method:"POST",body:JSON.stringify({athleteId:rel.relationship.athleteId,athleteEmail:email,passport:snapshot})});
}
async function syncPassportBestEffort(userId:string) { try { await syncPassportToKyron(userId); } catch(e) { console.error("Career Passport sync to Kyron failed:",e); } }
app.get("/api/coaches", auth, async (_req, res) => {
  try {
    const data = await kyron("/coaches");
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.json({ coaches: data.coaches || [], source: "kyron", integrationConfigured: true, fetchedAt: new Date().toISOString() });
  } catch (error) {
    res.status(502).json({ coaches: [], source: "kyron-unavailable", integrationConfigured: false,
      integrationError: error instanceof Error ? error.message : "Kyron unavailable" });
  }
});

app.get("/api/onboarding/invitations", auth, async (req: Authed, res) => {
	try {
		const email = (userSummary(req.userId!).email || "").toLowerCase();
		const data = await kyron(
			`/onboarding-invitations?email=${encodeURIComponent(email)}`,
		);
		res.json({ invitations: data.invitations || [] });
	} catch (error) {
		res.json({
			invitations: [],
			integrationConfigured: false,
			integrationError:
				error instanceof Error ? error.message : "Could not load invitations.",
		});
	}
});
app.post(
	"/api/onboarding/invitations/:id/respond",
	auth,
	async (req: Authed, res) => {
		const decision = req.body?.decision;
		if (!["accepted", "declined"].includes(decision))
			return res.status(400).json({ error: "Choose accept or decline." });
		try {
			const email = (userSummary(req.userId!).email || "").toLowerCase();
			const data = await kyron(
				`/onboarding-invitations/${encodeURIComponent(req.params.id)}/respond`,
				{
					method: "POST",
					body: JSON.stringify({ athleteEmail: email, decision }),
				},
			);
			if (decision === "accepted") await syncPassportBestEffort(req.userId!);
      res.json(data);
		} catch (error) {
			res.status(502).json({
				error:
					error instanceof Error
						? error.message
						: "Could not respond to invitation.",
			});
		}
	},
);
app.delete("/api/relationship", auth, async (req: Authed, res) => {
  try {
    const email = userSummary(req.userId!).email.toLowerCase();
    const result = await kyron(`/relationship?email=${encodeURIComponent(email)}`, { method: "DELETE" });
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Could not unassign coach." });
  }
});
app.get("/api/relationship", auth, async (req: Authed, res) => {
	try {
		const email = (userSummary(req.userId!).email || "").toLowerCase();
		const data = await kyron(
			`/relationship?email=${encodeURIComponent(email)}`,
		);
		res.json(data);
	} catch (error) {
		res.json({
			relationship: null,
			integrationConfigured: false,
			integrationError:
				error instanceof Error ? error.message : "Could not load relationship.",
		});
	}
});
// Coach notes are stored in Kyron. Akiles proxies the authenticated athlete's
// request to the existing Kyron integration endpoint; no Akiles API URL is needed.
app.get("/api/coach-notes", auth, async (req: Authed, res) => {
	try {
		const email = userSummary(req.userId!).email.toLowerCase();
		const data = await kyron(`/coach-notes?email=${encodeURIComponent(email)}`);
		res.json({ notes: data.notes || [], coachName: data.coachName || null });
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Could not load coach notes from Kyron.";
		console.error("Could not load Kyron coach notes:", message);
		res.status(502).json({ error: message });
	}
});

// ---------------- CAREER PASSPORT (athlete-owned identity + roadmap + consent) ----------------
const athleteRecordTypes = new Set(["qualification","certification","achievement","competition","experience","milestone","other"]);
const athleteShareScopes = new Set(["profile","records"]);
const roadmapCheckpoints:Record<string,string[]> = {
 professional_sport:["sport_foundation","sport_readiness","sport_local","sport_state","sport_national","sport_elite","sport_olympic"],
 promotional_fighter:["promo_foundation","promo_amateur_ready","promo_amateur_record","promo_advanced_amateur","promo_pro_ready","promo_debut","promo_entry"],
 self_defence:["defence_awareness","defence_physical","defence_practical","defence_advanced","defence_specialist","defence_instructor"]
};
const roadmapStartLevels:Record<string,string[]> = {
 professional_sport:["beginner","recreational","trained","novice","amateur","elite","contender"],
 promotional_fighter:["beginner","recreational","trained","novice","amateur","elite","professional"],
 self_defence:["beginner","recreational","trained","scenario","advanced","specialist","instructor"]
};
function readPassport(userId:string) {
 const profile=db.prepare("SELECT headline,career_goal AS careerGoal,pathways_json AS pathwaysJson,biography,updated_at AS updatedAt FROM athlete_passport_profiles WHERE user_id=?").get(userId) as any;
 const records=db.prepare("SELECT id,record_type AS type,title,issuer,description,issued_on AS issuedOn,evidence_url AS evidenceUrl,created_at AS createdAt FROM athlete_passport_records WHERE user_id=? ORDER BY created_at DESC").all(userId);
 const shares=db.prepare("SELECT id,recipient_name AS recipientName,recipient_type AS recipientType,scopes_json AS scopesJson,expires_at AS expiresAt,revoked_at AS revokedAt,created_at AS createdAt FROM athlete_passport_shares WHERE user_id=? ORDER BY created_at DESC").all(userId).map((x:any)=>({...x,scopes:JSON.parse(x.scopesJson),scopesJson:undefined}));
 const rr=db.prepare("SELECT goal_key AS goal,start_checkpoint AS startCheckpoint,progress_json AS progressJson,updated_at AS updatedAt FROM athlete_passport_roadmaps WHERE user_id=?").get(userId) as any;
 return {profile:profile?{...profile,pathways:JSON.parse(profile.pathwaysJson),pathwaysJson:undefined}:{headline:"",careerGoal:"",pathways:[],biography:""},records,shares,roadmap:rr?{goal:rr.goal,startCheckpoint:rr.startCheckpoint,progress:JSON.parse(rr.progressJson),updatedAt:rr.updatedAt}:{goal:null,startCheckpoint:null,progress:{}}};
}
app.get("/api/passport", auth, async (req:Authed,res)=>{ const result=readPassport(req.userId!); await syncPassportBestEffort(req.userId!); res.setHeader("Cache-Control","no-store");res.json(result); });
app.put("/api/passport", auth, writeRateLimit, async (req:Authed,res)=>{
 const b=req.body||{};const headline=String(b.headline||"").trim().slice(0,120);const careerGoal=String(b.careerGoal||"").trim().slice(0,240);const biography=String(b.biography||"").trim().slice(0,2000);const pathways=Array.isArray(b.pathways)?[...new Set(b.pathways.filter((x:any)=>typeof x==="string").map((x:string)=>x.trim()).filter((x:string)=>["athlete","coaching-performance","sports-business","sports-medicine-support"].includes(x)))].slice(0,4):[];
 db.prepare(`INSERT INTO athlete_passport_profiles(user_id,headline,career_goal,pathways_json,biography,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline,career_goal=excluded.career_goal,pathways_json=excluded.pathways_json,biography=excluded.biography,updated_at=CURRENT_TIMESTAMP`).run(req.userId,headline,careerGoal,JSON.stringify(pathways),biography);await syncPassportBestEffort(req.userId!);res.json({success:true});
});
app.put("/api/passport/roadmap", auth, writeRateLimit, async (req:Authed,res)=>{
 const goal=String(req.body?.goal||"");const start=String(req.body?.startCheckpoint||"");if(!roadmapStartLevels[goal]?.includes(start))return res.status(400).json({error:"Choose a valid goal and starting level for that pathway."});
 db.prepare(`INSERT INTO athlete_passport_roadmaps(user_id,goal_key,start_checkpoint,progress_json,updated_at) VALUES(?,?,?,'{}',CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET goal_key=excluded.goal_key,start_checkpoint=excluded.start_checkpoint,progress_json=CASE WHEN goal_key=excluded.goal_key AND start_checkpoint=excluded.start_checkpoint THEN progress_json ELSE '{}' END,updated_at=CURRENT_TIMESTAMP`).run(req.userId,goal,start);await syncPassportBestEffort(req.userId!);res.json({success:true,roadmap:readPassport(req.userId!).roadmap});
});
app.put("/api/passport/roadmap/progress", auth, writeRateLimit, async (req:Authed,res)=>{
 const checkpointId=String(req.body?.checkpointId||"");const status=String(req.body?.status||"");if(!["in_progress","completed","not_started"].includes(status))return res.status(400).json({error:"Choose a valid athlete progress status."});
 const row=db.prepare("SELECT goal_key AS goal,progress_json AS progressJson FROM athlete_passport_roadmaps WHERE user_id=?").get(req.userId!) as any;if(!row)return res.status(409).json({error:"Choose and save a roadmap first."});if(!roadmapCheckpoints[row.goal]?.includes(checkpointId))return res.status(400).json({error:"Checkpoint does not belong to your selected roadmap."});
 const progress=JSON.parse(row.progressJson||"{}");progress[checkpointId]=status;db.prepare("UPDATE athlete_passport_roadmaps SET progress_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").run(JSON.stringify(progress),req.userId);await syncPassportBestEffort(req.userId!);res.json({success:true,roadmap:readPassport(req.userId!).roadmap});
});
app.post("/api/passport/records", auth, writeRateLimit, async (req:Authed,res)=>{
 const b=req.body||{};const type=String(b.type||"");const title=String(b.title||"").trim();const issuer=String(b.issuer||"").trim().slice(0,160);const description=String(b.description||"").trim().slice(0,1200);const issuedOn=typeof b.issuedOn==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(b.issuedOn)?b.issuedOn:null;const evidenceUrl=String(b.evidenceUrl||"").trim();if(!athleteRecordTypes.has(type)||title.length<2||title.length>160)return res.status(400).json({error:"Choose a record type and provide a title (2–160 characters)."});if(evidenceUrl&&(!/^https:\/\//i.test(evidenceUrl)||evidenceUrl.length>1000))return res.status(400).json({error:"Evidence links must be valid HTTPS URLs."});
 const id=randomUUID();db.prepare("INSERT INTO athlete_passport_records(id,user_id,record_type,title,issuer,description,issued_on,evidence_url) VALUES(?,?,?,?,?,?,?,?)").run(id,req.userId,type,title,issuer,description,issuedOn,evidenceUrl);await syncPassportBestEffort(req.userId!);res.status(201).json({id});
});
app.delete("/api/passport/records/:id", auth, writeRateLimit, async (req:Authed,res)=>{const r=db.prepare("DELETE FROM athlete_passport_records WHERE id=? AND user_id=?").run(req.params.id,req.userId);if(!r.changes)return res.status(404).json({error:"Passport record not found."});await syncPassportBestEffort(req.userId!);res.json({success:true});});
app.post("/api/passport/shares", auth, writeRateLimit, (req:Authed,res)=>{
 const b=req.body||{};const recipientName=String(b.recipientName||"").trim().slice(0,120);const recipientType=String(b.recipientType||"");const scopes=Array.isArray(b.scopes)?[...new Set(b.scopes.filter((x:any)=>athleteShareScopes.has(x)))]:[];const days=Number(b.validDays||30);if(recipientName.length<2||!['arete','institute','partner','other'].includes(recipientType)||!scopes.length||!Number.isInteger(days)||days<1||days>90)return res.status(400).json({error:"Provide recipient, type, at least one data scope and expiry between 1 and 90 days."});
 const id=randomUUID();const token=randomBytes(32).toString("base64url");const hash=createHash("sha256").update(token).digest("hex");const expiresAt=new Date(Date.now()+days*86400000).toISOString();db.prepare("INSERT INTO athlete_passport_shares(id,user_id,recipient_name,recipient_type,token_hash,scopes_json,expires_at) VALUES(?,?,?,?,?,?,?)").run(id,req.userId,recipientName,recipientType,hash,JSON.stringify(scopes),expiresAt);res.status(201).json({id,shareToken:token,expiresAt,warning:"Copy this token now. It will not be shown again."});
});
app.delete("/api/passport/shares/:id", auth, writeRateLimit, (req:Authed,res)=>{const r=db.prepare("UPDATE athlete_passport_shares SET revoked_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND revoked_at IS NULL").run(req.params.id,req.userId);if(!r.changes)return res.status(404).json({error:"Active share not found."});res.json({success:true});});
app.get("/api/passport/shared/:token", rateLimit(30, 60 * 1000), (req,res)=>{
 const hash=createHash("sha256").update(String(req.params.token||"")).digest("hex");const share=db.prepare("SELECT * FROM athlete_passport_shares WHERE token_hash=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP").get(hash) as any;if(!share)return res.status(404).json({error:"This Career Passport share is invalid, expired or revoked."});const user=db.prepare("SELECT id,name FROM users WHERE id=?").get(share.user_id) as any;if(!user)return res.status(404).json({error:"Passport owner unavailable."});db.prepare("INSERT INTO athlete_passport_share_access(id,share_id,requester) VALUES(?,?,?)").run(randomUUID(),share.id,String(req.headers["x-share-client"]||"").slice(0,120));const scopes=JSON.parse(share.scopes_json);const out:any={owner:{name:user.name},expiresAt:share.expires_at};if(scopes.includes("profile")){const p=db.prepare("SELECT headline,career_goal AS careerGoal,pathways_json AS pathwaysJson,biography FROM athlete_passport_profiles WHERE user_id=?").get(share.user_id) as any;out.profile=p?{...p,pathways:JSON.parse(p.pathwaysJson),pathwaysJson:undefined}:null;}if(scopes.includes("records"))out.records=db.prepare("SELECT record_type AS type,title,issuer,description,issued_on AS issuedOn FROM athlete_passport_records WHERE user_id=? ORDER BY created_at DESC").all(share.user_id);res.setHeader("Cache-Control","no-store");res.json(out);
});

app.get("/api/feedback", auth, (req: Authed, res) => {
	const feedback = db
		.prepare(
			"SELECT id,coach_id AS coachId,coach_name AS coachName,message,created_at AS createdAt FROM feedback WHERE user_id=? ORDER BY created_at DESC",
		)
		.all(req.userId);
	res.json({ feedback });
});
app.use((_req, res) => res.status(404).json({ error: "Route not found." }));
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  if (message === "Origin is not allowed by CORS.") return res.status(403).json({ error: message });
  if (error instanceof SyntaxError) return res.status(400).json({ error: "Request body contains invalid JSON." });
  console.error("Unhandled API error:", error);
  return res.status(500).json({ error: "Internal server error." });
});

const server = app.listen(PORT, () =>
  console.log(`Akiles Athlete API listening on port ${PORT}; database=${dbPath}`),
);

function shutdown(signal: string) {
  console.log(`${signal} received; closing Akiles API and SQLite database.`);
  server.close(() => {
    try { db.pragma("wal_checkpoint(TRUNCATE)"); } catch (error) { console.error("WAL checkpoint failed:", error); }
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

