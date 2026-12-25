import { afterEach, beforeEach, expect, test } from "bun:test";
import { GET } from "../../src/app/api/hue/isochrone/route";

type PoolGlobalState = {
	pool?: unknown;
	demoProxyPool?: unknown;
	demoOfflineCooldownUntil: number;
};

const env = process.env as Record<string, string | undefined>;
const globalPoolKey = Symbol.for("ecom.db.poolState");
const poolGlobals = globalThis as Record<symbol, PoolGlobalState | undefined>;

const savedEnv = {
	DATABASE_URL: env.DATABASE_URL,
	NODE_ENV: env.NODE_ENV,
	HUE_VALHALLA_URL: env.HUE_VALHALLA_URL,
	VALHALLA_URL: env.VALHALLA_URL,
};

let savedPoolState: PoolGlobalState | undefined;

function resetPoolState() {
	const state = poolGlobals[globalPoolKey];
	savedPoolState = state ? { ...state } : undefined;
	if (state) {
		state.pool = undefined;
		state.demoProxyPool = undefined;
		state.demoOfflineCooldownUntil = 0;
	}
}

function restorePoolState() {
	if (savedPoolState) {
		poolGlobals[globalPoolKey] = savedPoolState;
	} else {
		delete poolGlobals[globalPoolKey];
	}
	savedPoolState = undefined;
}

beforeEach(() => {
	resetPoolState();
	delete env.DATABASE_URL;
	delete env.HUE_VALHALLA_URL;
	delete env.VALHALLA_URL;
	env.NODE_ENV = "production";
});

afterEach(() => {
	for (const [k, v] of Object.entries(savedEnv)) {
		if (v === undefined) delete env[k];
		else env[k] = v;
	}
	restorePoolState();
});

test("GET /api/hue/isochrone?check=1 uses local quota fallback without DATABASE_URL", async () => {
	const response = await GET(
		new Request("http://127.0.0.1:3000/api/hue/isochrone?check=1"),
	);
	expect(response.status).toBe(200);
	const body = (await response.json()) as {
		configured: boolean;
		provider: string;
		source: string;
	};
	expect(body).toMatchObject({
		configured: false,
		provider: "none",
		source: "none",
	});
});

test("GET /api/hue/isochrone?check=1&strict=1 does not qualify as check-only and keeps quota DB guard in production without DB", async () => {
	const response = await GET(
		new Request("http://127.0.0.1:3000/api/hue/isochrone?check=1&strict=1"),
	);
	expect(response.status).toBe(503);
});

test("GET /api/hue/isochrone?check=1&strict=1 stays isolated even when a prior test populated global poolState", async () => {
	const priorPool = { marker: "ci-pool" };
	const state = poolGlobals[globalPoolKey];
	const previousPool = state ? { ...state } : undefined;
	poolGlobals[globalPoolKey] = {
		pool: priorPool,
		demoProxyPool: undefined,
		demoOfflineCooldownUntil: 0,
	};
	try {
		restorePoolState();
		resetPoolState();
		const response = await GET(
			new Request("http://127.0.0.1:3000/api/hue/isochrone?check=1&strict=1"),
		);
		expect(response.status).toBe(503);
	} finally {
		savedPoolState = previousPool;
	}
});

test("GET /api/hue/isochrone?strict=1 in test env returns 503 routing_unconfigured", async () => {
	env.NODE_ENV = "test";
	const response = await GET(
		new Request(
			"http://127.0.0.1:3000/api/hue/isochrone?lon=107.5909&lat=16.4637&strict=1",
		),
	);
	expect(response.status).toBe(503);
	const body = (await response.json()) as {
		configured: boolean;
		error: string;
		source: string;
	};
	expect(body).toMatchObject({
		configured: false,
		error: "routing_unconfigured",
		source: "none",
	});
});
