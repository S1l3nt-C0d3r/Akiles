import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ShieldCheck, Plus, Trash2, Copy, LockKeyhole } from "lucide-react";

const API = (
	import.meta.env.VITE_API_URL || "http://localhost:4100/api"
).replace(/\/+$/, "");

type RecordItem = {
	id: string;
	type: string;
	title: string;
	issuer: string;
	description: string;
	issuedOn: string | null;
	evidenceUrl: string;
	verificationStatus: string;
	createdAt: string;
};

type Share = {
	id: string;
	recipientName: string;
	recipientType: string;
	scopes: string[];
	expiresAt: string;
	revokedAt: string | null;
};

type PassportData = {
	profile: {
		headline: string;
		careerGoal: string;
		pathways: string[];
		biography: string;
	};
	records: RecordItem[];
	shares: Share[];
};

const emptyData: PassportData = {
	profile: {
		headline: "",
		careerGoal: "",
		pathways: [],
		biography: "",
	},
	records: [],
	shares: [],
};

const emptyRecord = {
	type: "achievement",
	title: "",
	issuer: "",
	description: "",
	issuedOn: "",
	evidenceUrl: "",
};

const pathways = [
	["athlete", "Athlete"],
	["coaching-performance", "Coaching & Performance"],
	["sports-business", "Sports Business & Operations"],
	["sports-medicine-support", "Sports Medicine & Support"],
];

const recordTypes = [
	"qualification",
	"certification",
	"achievement",
	"competition",
	"experience",
	"milestone",
	"other",
];

export default function CareerPassport({ token }: { token: string }) {
	const [data, setData] = useState<PassportData>(emptyData);
	const [record, setRecord] = useState(emptyRecord);

	const [grant, setGrant] = useState({
		recipientName: "",
		recipientType: "arete",
		profile: true,
		records: true,
		validDays: 30,
	});

	const [shareToken, setShareToken] = useState("");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [busy, setBusy] = useState(false);
	const [saving, setSaving] = useState(false);

	const request = useCallback(
		async (path: string, init: RequestInit = {}) => {
			if (!token) {
				throw new Error("Your session has expired. Please sign in again.");
			}

			const response = await fetch(`${API}${path}`, {
				...init,
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
					...(init.headers || {}),
				},
			});

			const result = await response.json().catch(() => ({}));

			if (!response.ok) {
				throw new Error(
					result.error ||
						result.message ||
						`Request failed (${response.status})`,
				);
			}

			return result;
		},
		[token],
	);

	const load = useCallback(async () => {
		setBusy(true);
		setError("");

		try {
			const result = await request("/passport");

			setData({
				profile: {
					...emptyData.profile,
					...(result.profile || {}),
					pathways: Array.isArray(result.profile?.pathways)
						? result.profile.pathways
						: [],
				},
				records: Array.isArray(result.records) ? result.records : [],
				shares: Array.isArray(result.shares) ? result.shares : [],
			});
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Could not load your Career Passport.",
			);
		} finally {
			setBusy(false);
		}
	}, [request]);

	useEffect(() => {
		void load();
	}, [load]);

	const saveProfile = async () => {
		setSaving(true);
		setError("");
		setNotice("");

		try {
			await request("/passport", {
				method: "PUT",
				body: JSON.stringify(data.profile),
			});

			setNotice("Career Passport profile saved.");
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Could not save your profile.",
			);
		} finally {
			setSaving(false);
		}
	};

	const addRecord = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError("");
		setNotice("");

		try {
			await request("/passport/records", {
				method: "POST",
				body: JSON.stringify({
					...record,
					issuedOn: record.issuedOn || null,
				}),
			});

			setRecord({ ...emptyRecord });
			setNotice("Record added as self-reported.");
			await load();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Could not add this record.",
			);
		}
	};

	const deleteRecord = async (id: string) => {
		if (!window.confirm("Remove this career record?")) return;

		setError("");
		setNotice("");

		try {
			await request(`/passport/records/${encodeURIComponent(id)}`, {
				method: "DELETE",
			});

			setNotice("Career record removed.");
			await load();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Could not remove this record.",
			);
		}
	};

	const createShare = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError("");
		setNotice("");
		setShareToken("");

		const scopes = [
			...(grant.profile ? ["profile"] : []),
			...(grant.records ? ["records"] : []),
		];

		if (scopes.length === 0) {
			setError("Select at least one section to share.");
			return;
		}

		try {
			const result = await request("/passport/shares", {
				method: "POST",
				body: JSON.stringify({
					recipientName: grant.recipientName.trim(),
					recipientType: grant.recipientType,
					scopes,
					validDays: grant.validDays,
				}),
			});

			setShareToken(result.shareToken || "");
			setGrant((previous) => ({
				...previous,
				recipientName: "",
			}));

			setNotice("Sharing permission created.");
			await load();
		} catch (err) {
			setError(
				err instanceof Error
					? err.message
					: "Could not create sharing permission.",
			);
		}
	};

	const revokeShare = async (id: string) => {
		if (!window.confirm("Revoke this sharing permission?")) return;

		setError("");
		setNotice("");

		try {
			await request(`/passport/shares/${encodeURIComponent(id)}`, {
				method: "DELETE",
			});

			setNotice("Access revoked.");
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Could not revoke access.");
		}
	};

	const togglePathway = (path: string) => {
		setData((previous) => ({
			...previous,
			profile: {
				...previous.profile,
				pathways: previous.profile.pathways.includes(path)
					? previous.profile.pathways.filter((item) => item !== path)
					: [...previous.profile.pathways, path],
			},
		}));
	};

	const copyToken = async () => {
		try {
			await navigator.clipboard.writeText(shareToken);
			setNotice("Sharing token copied.");
		} catch {
			setError("Could not copy the token. Please select and copy it manually.");
		}
	};

	return (
		<div className="passport-view">
			<div className="page-head">
				<div className="eyebrow">IDENTITY / CAREER RECORD</div>
				<h1>Your Career Passport.</h1>
				<p>
					A portable record of your athletic development, achievements and
					professional direction. You control what is shared.
				</p>
			</div>

			<div className="privacy-note">
				<ShieldCheck size={18} />
				<div>
					<b>PRIVATE BY DEFAULT</b>
					<span>
						Only you can see your Passport unless you create a time-limited
						sharing permission. Sensitive injury and medical details are
						deliberately excluded.
					</span>
				</div>
			</div>

			{error && (
				<div className="error-banner" role="alert">
					{error}
					<button onClick={() => setError("")} aria-label="Dismiss error">
						×
					</button>
				</div>
			)}

			{notice && (
				<div className="integration-banner" role="status">
					<b>{notice}</b>
				</div>
			)}

			{busy && <div className="loading-line" />}

			{/* ATHLETE PROFILE */}

			<section className="panel profile-panel">
				<div className="panel-head">
					<div>
						<div className="eyebrow">ATHLETE CAREER IDENTITY</div>
						<h3>Profile & Direction</h3>
					</div>
					<ShieldCheck size={18} />
				</div>

				<div className="form-grid">
					<label>
						Professional headline
						<input
							maxLength={120}
							value={data.profile.headline}
							onChange={(e) =>
								setData((previous) => ({
									...previous,
									profile: {
										...previous.profile,
										headline: e.target.value,
									},
								}))
							}
							placeholder="e.g. Amateur boxer pursuing a competitive career"
						/>
					</label>

					<label>
						Career goal
						<input
							maxLength={240}
							value={data.profile.careerGoal}
							onChange={(e) =>
								setData((previous) => ({
									...previous,
									profile: {
										...previous.profile,
										careerGoal: e.target.value,
									},
								}))
							}
							placeholder="What are you working towards?"
						/>
					</label>

					<label className="wide">
						Biography
						<textarea
							rows={4}
							maxLength={2000}
							value={data.profile.biography}
							onChange={(e) =>
								setData((previous) => ({
									...previous,
									profile: {
										...previous.profile,
										biography: e.target.value,
									},
								}))
							}
						/>
					</label>

					<div className="wide">
						<b>Career pathways of interest</b>

						<div className="passport-pathways">
							{pathways.map(([id, label]) => (
								<label key={id}>
									<input
										type="checkbox"
										checked={data.profile.pathways.includes(id)}
										onChange={() => togglePathway(id)}
									/>
									{label}
								</label>
							))}
						</div>
					</div>
				</div>

				<div className="modal-actions">
					<button
						className="gold-button"
						onClick={saveProfile}
						disabled={saving || busy}
					>
						{saving ? "SAVING..." : "SAVE PASSPORT"}
						<ShieldCheck size={15} />
					</button>
				</div>
			</section>

			{/* CAREER RECORDS */}

			<section className="panel profile-panel">
				<div className="panel-head">
					<div>
						<div className="eyebrow">ACHIEVEMENTS / DEVELOPMENT</div>
						<h3>Career Records</h3>
					</div>
					<Plus size={18} />
				</div>

				<p className="muted">
					Add qualifications, competitions, achievements, experience and
					milestones. New entries are self-reported until independently
					verified.
				</p>

				<form onSubmit={addRecord}>
					<div className="form-grid">
						<label>
							Record type
							<select
								value={record.type}
								onChange={(e) => setRecord({ ...record, type: e.target.value })}
							>
								{recordTypes.map((type) => (
									<option key={type} value={type}>
										{type.charAt(0).toUpperCase() + type.slice(1)}
									</option>
								))}
							</select>
						</label>

						<label>
							Title
							<input
								required
								minLength={2}
								maxLength={160}
								value={record.title}
								onChange={(e) =>
									setRecord({ ...record, title: e.target.value })
								}
							/>
						</label>

						<label>
							Issuer / Organiser
							<input
								maxLength={160}
								value={record.issuer}
								onChange={(e) =>
									setRecord({ ...record, issuer: e.target.value })
								}
							/>
						</label>

						<label>
							Date
							<input
								type="date"
								value={record.issuedOn}
								onChange={(e) =>
									setRecord({ ...record, issuedOn: e.target.value })
								}
							/>
						</label>

						<label className="wide">
							Description
							<textarea
								rows={3}
								maxLength={1200}
								value={record.description}
								onChange={(e) =>
									setRecord({ ...record, description: e.target.value })
								}
							/>
						</label>

						<label className="wide">
							Evidence URL (optional, HTTPS)
							<input
								type="url"
								value={record.evidenceUrl}
								onChange={(e) =>
									setRecord({ ...record, evidenceUrl: e.target.value })
								}
								placeholder="https://..."
							/>
						</label>
					</div>

					<button className="gold-button" type="submit" disabled={busy}>
						<Plus size={15} />
						ADD RECORD
					</button>
				</form>

				<div className="passport-record-list">
					{data.records.map((item) => (
						<article className="passport-record" key={item.id}>
							<div>
								<b>{item.title}</b>
								<span>
									{item.type} · {item.issuer || "No issuer listed"}
								</span>
								{item.description && <small>{item.description}</small>}
								{item.issuedOn && (
									<small>
										Date: {new Date(item.issuedOn).toLocaleDateString()}
									</small>
								)}
							</div>

							<span className="record-status">
								{(item.verificationStatus || "self_reported").replace(
									/_/g,
									" ",
								)}
							</span>

							<button
								className="icon-button"
								title="Remove record"
								aria-label={`Remove ${item.title}`}
								onClick={() => void deleteRecord(item.id)}
							>
								<Trash2 size={16} />
							</button>
						</article>
					))}

					{!data.records.length && (
						<p className="muted">Your career records will appear here.</p>
					)}
				</div>
			</section>

			{/* CONSENT AND SHARING */}

			<section className="panel profile-panel">
				<div className="panel-head">
					<div>
						<div className="eyebrow">CONSENT / PORTABILITY</div>
						<h3>Sharing Permissions</h3>
					</div>
					<LockKeyhole size={18} />
				</div>

				<p className="muted">
					Grant an institute, Areté or partner temporary access to selected
					Passport sections. Every grant can be revoked.
				</p>

				<form onSubmit={createShare}>
					<div className="form-grid">
						<label>
							Recipient name
							<input
								required
								minLength={2}
								maxLength={120}
								value={grant.recipientName}
								onChange={(e) =>
									setGrant({
										...grant,
										recipientName: e.target.value,
									})
								}
							/>
						</label>

						<label>
							Recipient type
							<select
								value={grant.recipientType}
								onChange={(e) =>
									setGrant({
										...grant,
										recipientType: e.target.value,
									})
								}
							>
								<option value="arete">Areté</option>
								<option value="institute">Institute</option>
								<option value="partner">Partner</option>
								<option value="other">Other</option>
							</select>
						</label>

						<label>
							Validity (days)
							<input
								type="number"
								min={1}
								max={90}
								required
								value={grant.validDays}
								onChange={(e) =>
									setGrant({
										...grant,
										validDays: Number(e.target.value),
									})
								}
							/>
						</label>

						<div className="wide passport-pathways">
							<label>
								<input
									type="checkbox"
									checked={grant.profile}
									onChange={(e) =>
										setGrant({
											...grant,
											profile: e.target.checked,
										})
									}
								/>
								Profile
							</label>

							<label>
								<input
									type="checkbox"
									checked={grant.records}
									onChange={(e) =>
										setGrant({
											...grant,
											records: e.target.checked,
										})
									}
								/>
								Records
							</label>
						</div>
					</div>

					<button className="gold-button" type="submit" disabled={busy}>
						CREATE CONSENT LINK
					</button>
				</form>

				{shareToken && (
					<div className="integration-banner">
						<b>Copy this one-time token now. It will not be shown again.</b>

						<code className="share-token">{shareToken}</code>

						<button
							className="secondary-button"
							onClick={() => void copyToken()}
						>
							<Copy size={14} />
							COPY TOKEN
						</button>
					</div>
				)}

				<div className="passport-record-list">
					{data.shares.map((share) => (
						<article className="passport-record" key={share.id}>
							<div>
								<b>{share.recipientName}</b>
								<span>
									{share.recipientType} · {share.scopes.join(", ")}
								</span>
								<small>
									Expires: {new Date(share.expiresAt).toLocaleDateString()}
								</small>
							</div>

							{share.revokedAt ? (
								<span className="muted">Revoked</span>
							) : (
								<button
									className="secondary-button"
									onClick={() => void revokeShare(share.id)}
								>
									REVOKE
								</button>
							)}
						</article>
					))}

					{!data.shares.length && (
						<p className="muted">No sharing permissions created yet.</p>
					)}
				</div>
			</section>
		</div>
	);
}
