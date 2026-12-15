import { useEffect, useState, type FormEvent } from "react";
import {
  ShieldCheck,
  Plus,
  Trash2,
  Copy,
  LockKeyhole,
  Target,
  Flag,
  CircleCheck,
  Circle,
  Clock3,
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:4100/api";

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

type GoalKey =
  | "professional_sport"
  | "promotional_fighter"
  | "self_defence";

type ProgressStatus =
  | "not_started"
  | "in_progress"
  | "submitted"
  | "verified";

type Checkpoint = {
  id: string;
  title: string;
  summary: string;
  requirements: string[];
  evidence: string[];
};

type Roadmap = {
  goal: string | null;
  startCheckpoint: string | null;
  progress: Record<string, ProgressStatus>;
};

type Data = {
  profile: {
    headline: string;
    careerGoal: string;
    pathways: string[];
    biography: string;
  };
  records: RecordItem[];
  shares: Share[];
  roadmap: Roadmap;
};

const empty: Data = {
  profile: {
    headline: "",
    careerGoal: "",
    pathways: [],
    biography: "",
  },
  records: [],
  shares: [],
  roadmap: {
    goal: null,
    startCheckpoint: null,
    progress: {},
  },
};

const routes: Record<
  GoalKey,
  {
    label: string;
    description: string;
    checkpoints: Checkpoint[];
  }
> = {
  professional_sport: {
    label: "Professional Sport Route",
    description:
      "Progress through organized competition toward elite, national and potentially Olympic-level sport. Selection and qualification rules depend on the sport and governing federation.",
    checkpoints: [
      {
        id: "sport_foundation",
        title: "Foundation & technical development",
        summary:
          "Build reliable fundamentals and a sustainable training routine.",
        requirements: [
          "Demonstrate core discipline-specific techniques",
          "Build consistent coach-led training",
          "Develop baseline conditioning and movement",
        ],
        evidence: ["Training history", "Coach assessment"],
      },
      {
        id: "sport_readiness",
        title: "Competition readiness",
        summary:
          "Establish that you are ready to enter suitable sanctioned competition.",
        requirements: [
          "Complete coach-led technical assessment",
          "Understand competition rules and eligibility",
          "Complete required preparation and safety checks",
        ],
        evidence: [
          "Coach readiness assessment",
          "Required eligibility documents",
        ],
      },
      {
        id: "sport_local",
        title: "Local / district competition",
        summary:
          "Enter appropriate entry-level events and establish a competition record.",
        requirements: [
          "Register for suitable events",
          "Compete under the applicable rules",
          "Review performance with your coach",
        ],
        evidence: ["Official event result", "Competition record"],
      },
      {
        id: "sport_state",
        title: "State-level progression",
        summary:
          "Build consistency and pursue state-level events or selection routes.",
        requirements: [
          "Meet state event eligibility",
          "Demonstrate consistent performance",
          "Prepare for selection or qualification events",
        ],
        evidence: [
          "State event results",
          "Selection or qualification record",
        ],
      },
      {
        id: "sport_national",
        title: "National-level competition",
        summary:
          "Pursue national championships and recognized selection opportunities.",
        requirements: [
          "Meet national eligibility requirements",
          "Compete in recognized national events",
          "Maintain a documented performance record",
        ],
        evidence: ["National event results", "Federation records"],
      },
      {
        id: "sport_elite",
        title: "Elite / international pathway",
        summary:
          "Pursue elite camps, trials and international opportunities where eligible.",
        requirements: [
          "Meet sport-specific elite standards",
          "Pursue recognized trials or camps",
          "Understand the current international qualification system",
        ],
        evidence: [
          "Trial or camp selection",
          "International event results",
        ],
      },
      {
        id: "sport_olympic",
        title: "Olympic qualification pathway",
        summary:
          "Work toward qualification through the official sport-specific system. Reaching this checkpoint is not an automatic Olympic selection.",
        requirements: [
          "Meet the applicable international qualification criteria",
          "Compete in designated qualification events if required",
          "Secure selection through the recognized governing body",
        ],
        evidence: [
          "Official qualification result",
          "Governing-body selection confirmation",
        ],
      },
    ],
  },

  promotional_fighter: {
    label: "Promotional Fighter Route",
    description:
      "Build an amateur record, demonstrate professional readiness, make a professional debut and progress toward suitable fight promotions.",
    checkpoints: [
      {
        id: "promo_foundation",
        title: "Technical foundation",
        summary:
          "Develop reliable skills and conditioning under qualified coaching.",
        requirements: [
          "Build discipline-specific technical skills",
          "Develop strength, conditioning and fight IQ",
          "Train consistently with qualified supervision",
        ],
        evidence: ["Training history", "Coach assessment"],
      },
      {
        id: "promo_amateur_ready",
        title: "Amateur fight preparation",
        summary:
          "Prepare safely and technically for amateur competition.",
        requirements: [
          "Complete coach-led fight preparation",
          "Understand amateur rules and weight requirements",
          "Complete event-specific safety and eligibility checks",
        ],
        evidence: [
          "Coach readiness assessment",
          "Event eligibility",
        ],
      },
      {
        id: "promo_amateur_record",
        title: "Amateur competition record",
        summary:
          "Compete in appropriate amateur events and build a documented record.",
        requirements: [
          "Enter suitable amateur events",
          "Build a documented bout history",
          "Review performance and development areas",
        ],
        evidence: [
          "Official bout results",
          "Competition record",
        ],
      },
      {
        id: "promo_advanced_amateur",
        title: "Advanced amateur level",
        summary:
          "Demonstrate consistency against increasingly challenging competition.",
        requirements: [
          "Show technical and tactical consistency",
          "Compete at an appropriate level",
          "Build credible footage and coach recommendations",
        ],
        evidence: [
          "Bout record",
          "Coach recommendation",
          "Competition footage",
        ],
      },
      {
        id: "promo_pro_ready",
        title: "Professional readiness assessment",
        summary:
          "Evaluate whether a professional transition is appropriate.",
        requirements: [
          "Complete coach-led readiness review",
          "Review experience, footage and competitive record",
          "Check licensing, medical and regulatory requirements",
        ],
        evidence: [
          "Professional readiness assessment",
          "Required clearances",
        ],
      },
      {
        id: "promo_debut",
        title: "Professional debut",
        summary:
          "Make a properly sanctioned professional debut with an appropriate support team.",
        requirements: [
          "Meet professional licensing requirements",
          "Confirm appropriate coaching and management support",
          "Compete under professional rules",
        ],
        evidence: [
          "Official professional bout record",
          "License or registration where applicable",
        ],
      },
      {
        id: "promo_entry",
        title: "Promotion entry & progression",
        summary:
          "Build a professional profile and pursue opportunities with regional or larger promotions.",
        requirements: [
          "Build a credible professional record",
          "Prepare a professional athlete profile and footage",
          "Pursue suitable promotion opportunities",
        ],
        evidence: [
          "Professional record",
          "Promotion contract or bout confirmation",
        ],
      },
    ],
  },

  self_defence: {
    label: "Self-Defence Specialist Route",
    description:
      "Develop practical defensive ability, awareness, sound decision-making and optionally a pathway toward recognized instruction.",
    checkpoints: [
      {
        id: "defence_awareness",
        title: "Personal safety foundation",
        summary:
          "Learn awareness, boundaries, avoidance and de-escalation.",
        requirements: [
          "Understand situational awareness",
          "Practice boundary setting and verbal de-escalation",
          "Recognize when avoidance and escape are safest",
        ],
        evidence: [
          "Instructor assessment",
          "Course completion record",
        ],
      },
      {
        id: "defence_physical",
        title: "Physical fundamentals",
        summary:
          "Develop balance, movement, positioning and safe defensive fundamentals.",
        requirements: [
          "Demonstrate balance and movement fundamentals",
          "Practice basic defensive techniques safely",
          "Complete controlled partner drills",
        ],
        evidence: [
          "Instructor skills assessment",
          "Training history",
        ],
      },
      {
        id: "defence_practical",
        title: "Practical defensive skills",
        summary:
          "Apply defensive principles in controlled scenario-based training.",
        requirements: [
          "Practice escape and disengagement",
          "Demonstrate decision-making under pressure",
          "Complete supervised scenario exercises",
        ],
        evidence: [
          "Scenario assessment",
          "Instructor feedback",
        ],
      },
      {
        id: "defence_advanced",
        title: "Advanced scenario competence",
        summary:
          "Demonstrate safe and consistent responses across varied scenarios.",
        requirements: [
          "Complete progressively complex scenarios",
          "Show proportionate decision-making",
          "Demonstrate control and safe disengagement",
        ],
        evidence: [
          "Advanced instructor assessment",
          "Scenario completion record",
        ],
      },
      {
        id: "defence_specialist",
        title: "Specialist development",
        summary:
          "Develop depth in a chosen self-defence discipline or methodology.",
        requirements: [
          "Select a specialization",
          "Build a documented development record",
          "Pursue relevant recognized qualifications where available",
        ],
        evidence: [
          "Specialist qualification",
          "Instructor recommendation",
        ],
      },
      {
        id: "defence_instructor",
        title: "Optional instructor pathway",
        summary:
          "For athletes who want to teach, pursue recognized instructor preparation and supervised experience.",
        requirements: [
          "Complete relevant instructor qualification",
          "Gain supervised teaching experience",
          "Demonstrate safe teaching and safeguarding practices",
        ],
        evidence: [
          "Instructor certificate",
          "Supervised teaching record",
        ],
      },
    ],
  },
};

const starts: Record<
  GoalKey,
  {
    id: string;
    checkpoint: string;
    label: string;
    description: string;
  }[]
> = {
  professional_sport: [
    {
      id: "beginner",
      checkpoint: "sport_foundation",
      label: "Complete beginner",
      description: "No formal training or just starting.",
    },
    {
      id: "recreational",
      checkpoint: "sport_foundation",
      label: "Recreational practitioner",
      description:
        "Trains casually or for fitness, without competition experience.",
    },
    {
      id: "trained",
      checkpoint: "sport_readiness",
      label: "Trained practitioner",
      description:
        "Has foundational skills and consistent training, but has not competed.",
    },
    {
      id: "novice",
      checkpoint: "sport_local",
      label: "Novice competitor",
      description: "Has entered local or entry-level events.",
    },
    {
      id: "amateur",
      checkpoint: "sport_state",
      label: "Established amateur",
      description:
        "Has competition experience at district, state or equivalent level.",
    },
    {
      id: "elite",
      checkpoint: "sport_national",
      label: "Elite amateur",
      description:
        "Competes at a high level, potentially including national events.",
    },
    {
      id: "contender",
      checkpoint: "sport_elite",
      label: "National / international contender",
      description:
        "Already competing at elite level and pursuing higher selection.",
    },
  ],

  promotional_fighter: [
    {
      id: "beginner",
      checkpoint: "promo_foundation",
      label: "Complete beginner",
      description:
        "No formal combat-sports training or just starting.",
    },
    {
      id: "recreational",
      checkpoint: "promo_foundation",
      label: "Recreational practitioner",
      description:
        "Trains casually or regularly, without bout experience.",
    },
    {
      id: "trained",
      checkpoint: "promo_amateur_ready",
      label: "Trained practitioner",
      description:
        "Has technical foundations but has not competed.",
    },
    {
      id: "novice",
      checkpoint: "promo_amateur_record",
      label: "Novice amateur",
      description: "Has started amateur competition.",
    },
    {
      id: "amateur",
      checkpoint: "promo_advanced_amateur",
      label: "Established amateur",
      description:
        "Has a developing amateur record and experience.",
    },
    {
      id: "elite",
      checkpoint: "promo_pro_ready",
      label: "Elite amateur",
      description:
        "Has significant amateur experience and is considering a professional transition.",
    },
    {
      id: "professional",
      checkpoint: "promo_debut",
      label: "Professional fighter",
      description:
        "Already has professional experience and wants promotion progression.",
    },
  ],

  self_defence: [
    {
      id: "beginner",
      checkpoint: "defence_awareness",
      label: "Complete beginner",
      description:
        "New to structured self-defence training.",
    },
    {
      id: "recreational",
      checkpoint: "defence_awareness",
      label: "Recreational practitioner",
      description:
        "Has some casual martial arts or fitness experience.",
    },
    {
      id: "trained",
      checkpoint: "defence_physical",
      label: "Trained practitioner",
      description:
        "Has foundational movement and defensive skills.",
    },
    {
      id: "scenario",
      checkpoint: "defence_practical",
      label: "Scenario-trained practitioner",
      description:
        "Has completed supervised practical scenario training.",
    },
    {
      id: "advanced",
      checkpoint: "defence_advanced",
      label: "Advanced practitioner",
      description:
        "Has demonstrated competence in varied scenarios.",
    },
    {
      id: "specialist",
      checkpoint: "defence_specialist",
      label: "Specialist practitioner",
      description:
        "Has specialist training or qualifications.",
    },
    {
      id: "instructor",
      checkpoint: "defence_instructor",
      label: "Instructor / aspiring instructor",
      description:
        "Already teaching or pursuing instructor development.",
    },
  ],
};

export default function CareerPassport({
  token,
}: {
  token: string;
}) {
  const [data, setData] = useState<Data>(empty);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [shareToken, setShareToken] = useState("");

  const [record, setRecord] = useState({
    type: "achievement",
    title: "",
    issuer: "",
    description: "",
    issuedOn: "",
    evidenceUrl: "",
  });

  const [grant, setGrant] = useState({
    recipientName: "",
    recipientType: "arete",
    profile: true,
    records: true,
    validDays: 30,
  });

  const [goal, setGoal] = useState<GoalKey | null>(null);
  const [start, setStart] = useState("");

  const req = async (
    path: string,
    init: RequestInit = {},
  ) => {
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
        result.error || `Request failed (${response.status})`,
      );
    }

    return result;
  };

  const load = async () => {
    setBusy(true);
    setError("");

    try {
      const result = await req("/passport");

      setData(result);
      setGoal(result.roadmap?.goal || null);
      setStart(result.roadmap?.startCheckpoint || "");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not load Passport.",
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const selectedRoute = goal ? routes[goal] : null;
  const startOptions = goal ? starts[goal] : [];
  const startOption = startOptions.find(
    (option) => option.id === start,
  );

  const activeCheckpoint = startOption?.checkpoint || "";

  const activeIndex = selectedRoute
    ? Math.max(
        0,
        selectedRoute.checkpoints.findIndex(
          (checkpoint) => checkpoint.id === activeCheckpoint,
        ),
      )
    : 0;

  const progress = data.roadmap?.progress || {};

  const completedCount = selectedRoute
    ? selectedRoute.checkpoints.filter(
        (checkpoint) =>
          progress[checkpoint.id] === "verified",
      ).length
    : 0;

  const save = async () => {
    try {
      await req("/passport", {
        method: "PUT",
        body: JSON.stringify(data.profile),
      });

      setNotice("Career Passport profile saved.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not save profile.",
      );
    }
  };

  const saveRoadmap = async () => {
    if (!goal || !start) return;

    setBusy(true);
    setError("");

    try {
      const result = await req("/passport/roadmap", {
        method: "PUT",
        body: JSON.stringify({
          goal,
          startCheckpoint: start,
        }),
      });

      setData((previous) => ({
        ...previous,
        roadmap: result.roadmap,
      }));

      setNotice("Your career roadmap has been saved.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not save roadmap.",
      );
    } finally {
      setBusy(false);
    }
  };

  const updateProgress = async (
    id: string,
    status: ProgressStatus,
  ) => {
    try {
      const result = await req(
        "/passport/roadmap/progress",
        {
          method: "PUT",
          body: JSON.stringify({
            checkpointId: id,
            status,
          }),
        },
      );

      setData((previous) => ({
        ...previous,
        roadmap: result.roadmap,
      }));

      setNotice("Checkpoint progress updated.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not update checkpoint.",
      );
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();

    try {
      await req("/passport/records", {
        method: "POST",
        body: JSON.stringify(record),
      });

      setRecord({
        type: "achievement",
        title: "",
        issuer: "",
        description: "",
        issuedOn: "",
        evidenceUrl: "",
      });

      setNotice("Record added as self-reported.");
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not add record.",
      );
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();

    try {
      const scopes = [
        ...(grant.profile ? ["profile"] : []),
        ...(grant.records ? ["records"] : []),
      ];

      const result = await req("/passport/shares", {
        method: "POST",
        body: JSON.stringify({
          recipientName: grant.recipientName,
          recipientType: grant.recipientType,
          scopes,
          validDays: grant.validDays,
        }),
      });

      setShareToken(result.shareToken);

      setGrant({
        ...grant,
        recipientName: "",
      });

      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not create consent.",
      );
    }
  };

  const revoke = async (id: string) => {
    try {
      await req(`/passport/shares/${id}`, {
        method: "DELETE",
      });

      setNotice("Access revoked.");
      await load();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not revoke access.",
      );
    }
  };

  const togglePath = (path: string) => {
    setData({
      ...data,
      profile: {
        ...data.profile,
        pathways: data.profile.pathways.includes(path)
          ? data.profile.pathways.filter(
              (item) => item !== path,
            )
          : [...data.profile.pathways, path],
      },
    });
  };

  return (
    <div className="passport-view">
      <PageHead
        eyebrow="IDENTITY / CAREER RECORD"
        title="Your Career Passport."
        desc="A development roadmap and portable record of your progress, achievements and professional direction."
      />

      <div className="privacy-note">
        <ShieldCheck size={18} />
        <div>
          <b>PRIVATE BY DEFAULT</b>
          <span>
            Your Passport is visible to you. Your currently
            connected Kyron coach can view it while your
            coaching relationship is active. Other sharing
            remains explicit and revocable. Medical and
            injury details are excluded.
          </span>
        </div>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {notice && (
        <div className="integration-banner">
          <b>{notice}</b>
        </div>
      )}

      {busy && <div className="loading-line" />}

      <section className="panel profile-panel">
        <div className="panel-head">
          <div>
            <div className="eyebrow">
              YOUR DESTINATION / PROGRESSION MAP
            </div>
            <h3>Build your roadmap</h3>
          </div>
          <Target size={20} />
        </div>

        {!goal ? (
          <>
            <p className="muted">
              Choose the outcome you are working toward.
              Your roadmap will adapt to your current level.
            </p>

            <div className="passport-pathways roadmap-goals">
              {(Object.keys(routes) as GoalKey[]).map(
                (key) => (
                  <button
                    type="button"
                    className="roadmap-goal-card"
                    key={key}
                    onClick={() => {
                      setGoal(key);
                      setStart("");
                    }}
                  >
                    <b>{routes[key].label}</b>
                    <span>{routes[key].description}</span>
                    <small>SELECT PATHWAY →</small>
                  </button>
                ),
              )}
            </div>
          </>
        ) : (
          <>
            <div className="roadmap-selected-goal">
              <div>
                <span className="eyebrow">
                  SELECTED DESTINATION
                </span>
                <h2>{selectedRoute?.label}</h2>
                <p>{selectedRoute?.description}</p>
              </div>

              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setGoal(null);
                  setStart("");
                }}
              >
                CHANGE GOAL
              </button>
            </div>

            <div className="form-grid roadmap-start-form">
              <label className="wide">
                Where are you starting from?

                <select
                  value={start}
                  onChange={(event) =>
                    setStart(event.target.value)
                  }
                >
                  <option value="">
                    Choose your current checkpoint
                  </option>

                  {startOptions.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                    >
                      {option.label} — {option.description}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {start && (
              <div className="roadmap-start-summary">
                <b>
                  Your starting point: {startOption?.label}
                </b>

                <span>
                  {startOption?.description} This is your
                  claimed starting level; a coach can help
                  assess and confirm readiness.
                </span>

                <button
                  className="gold-button"
                  type="button"
                  disabled={busy}
                  onClick={saveRoadmap}
                >
                  SAVE MY ROADMAP <Flag size={15} />
                </button>
              </div>
            )}

            {data.roadmap?.goal === goal &&
              data.roadmap?.startCheckpoint && (
                <>
                  <div className="roadmap-progress-head">
                    <div>
                      <span className="eyebrow">
                        YOUR PROGRESSION
                      </span>
                      <h3>
                        {completedCount} of{" "}
                        {selectedRoute?.checkpoints.length}{" "}
                        checkpoints verified
                      </h3>
                    </div>

                    <span className="pill">
                      {Math.round(
                        (completedCount /
                          (selectedRoute?.checkpoints.length ||
                            1)) *
                          100,
                      )}
                      % VERIFIED
                    </span>
                  </div>

                  <div className="roadmap-track">
                    {selectedRoute?.checkpoints
                      .slice(activeIndex)
                      .map((checkpoint, index) => {
                        const status =
                          progress[checkpoint.id] ||
                          "not_started";

                        return (
                          <article
                            className={`roadmap-checkpoint ${status}`}
                            key={checkpoint.id}
                          >
                            <div className="roadmap-node">
                              {status === "verified" ? (
                                <CircleCheck size={20} />
                              ) : status === "in_progress" ||
                                status === "submitted" ? (
                                <Clock3 size={20} />
                              ) : (
                                <Circle size={20} />
                              )}
                            </div>

                            <div className="roadmap-checkpoint-content">
                              <div className="roadmap-checkpoint-top">
                                <span className="eyebrow">
                                  CHECKPOINT{" "}
                                  {activeIndex + index + 1}
                                </span>

                                <span
                                  className={`record-status ${status}`}
                                >
                                  {status.replace(/_/g, " ")}
                                </span>
                              </div>

                              <h4>{checkpoint.title}</h4>
                              <p>{checkpoint.summary}</p>

                              <div className="roadmap-detail-grid">
                                <div>
                                  <b>
                                    What you need to achieve
                                  </b>
                                  <ul>
                                    {checkpoint.requirements.map(
                                      (item) => (
                                        <li key={item}>
                                          {item}
                                        </li>
                                      ),
                                    )}
                                  </ul>
                                </div>

                                <div>
                                  <b>Evidence to add</b>
                                  <ul>
                                    {checkpoint.evidence.map(
                                      (item) => (
                                        <li key={item}>
                                          {item}
                                        </li>
                                      ),
                                    )}
                                  </ul>
                                </div>
                              </div>

                              <div className="roadmap-actions">
                                {status === "not_started" && (
                                  <button
                                    className="secondary-button"
                                    type="button"
                                    onClick={() =>
                                      updateProgress(
                                        checkpoint.id,
                                        "in_progress",
                                      )
                                    }
                                  >
                                    START CHECKPOINT
                                  </button>
                                )}

                                {status === "in_progress" && (
                                  <button
                                    className="gold-button"
                                    type="button"
                                    onClick={() =>
                                      updateProgress(
                                        checkpoint.id,
                                        "submitted",
                                      )
                                    }
                                  >
                                    SUBMIT FOR COACH REVIEW
                                  </button>
                                )}

                                {status === "submitted" && (
                                  <span className="muted">
                                    Awaiting coach review. Your
                                    coach can see this submission
                                    in Kyron.
                                  </span>
                                )}

                                {status === "verified" && (
                                  <span className="verified">
                                    <CircleCheck size={14} />
                                    COACH VERIFIED
                                  </span>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                  </div>

                  <p className="muted roadmap-note">
                    Earlier stages are treated as prior
                    experience, not automatically verified
                    achievements. Checkpoints requiring
                    federation, event or regulatory approval
                    must be verified against the relevant
                    authority.
                  </p>
                </>
              )}
          </>
        )}
      </section>

      <section className="panel profile-panel">
        <div className="panel-head">
          <div>
            <div className="eyebrow">
              ATHLETE CAREER IDENTITY
            </div>
            <h3>Profile & direction</h3>
          </div>
          <ShieldCheck size={18} />
        </div>

        <div className="form-grid">
          <label>
            Professional headline
            <input
              maxLength={120}
              value={data.profile.headline}
              onChange={(event) =>
                setData({
                  ...data,
                  profile: {
                    ...data.profile,
                    headline: event.target.value,
                  },
                })
              }
              placeholder="e.g. Amateur boxer pursuing competitive pathway"
            />
          </label>

          <label>
            Career goal
            <input
              maxLength={240}
              value={data.profile.careerGoal}
              onChange={(event) =>
                setData({
                  ...data,
                  profile: {
                    ...data.profile,
                    careerGoal: event.target.value,
                  },
                })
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
              onChange={(event) =>
                setData({
                  ...data,
                  profile: {
                    ...data.profile,
                    biography: event.target.value,
                  },
                })
              }
            />
          </label>

          <div className="wide">
            <b>Career pathways of interest</b>

            <div className="passport-pathways">
              {[
                ["athlete", "Athlete"],
                ["coaching-performance", "Coaching & Performance"],
                ["sports-business", "Sports Business & Operations"],
                [
                  "sports-medicine-support",
                  "Sports Medicine & Support",
                ],
              ].map(([id, label]) => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={data.profile.pathways.includes(id)}
                    onChange={() => togglePath(id)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button className="gold-button" onClick={save}>
            SAVE PASSPORT <ShieldCheck size={15} />
          </button>
        </div>
      </section>

      <section className="panel profile-panel">
        <div className="panel-head">
          <div>
            <div className="eyebrow">
              ACHIEVEMENTS / DEVELOPMENT
            </div>
            <h3>Career records</h3>
          </div>
          <Plus size={18} />
        </div>

        <p className="muted">
          Add qualifications, competitions, achievements,
          experience and milestones. New entries are
          self-reported until independently verified.
        </p>

        <form onSubmit={add}>
          <div className="form-grid">
            <label>
              Record type
              <select
                value={record.type}
                onChange={(event) =>
                  setRecord({
                    ...record,
                    type: event.target.value,
                  })
                }
              >
                {[
                  "qualification",
                  "certification",
                  "achievement",
                  "competition",
                  "experience",
                  "milestone",
                  "other",
                ].map((item) => (
                  <option key={item}>{item}</option>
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
                onChange={(event) =>
                  setRecord({
                    ...record,
                    title: event.target.value,
                  })
                }
              />
            </label>

            <label>
              Issuer / organiser
              <input
                maxLength={160}
                value={record.issuer}
                onChange={(event) =>
                  setRecord({
                    ...record,
                    issuer: event.target.value,
                  })
                }
              />
            </label>

            <label>
              Date
              <input
                type="date"
                value={record.issuedOn}
                onChange={(event) =>
                  setRecord({
                    ...record,
                    issuedOn: event.target.value,
                  })
                }
              />
            </label>

            <label className="wide">
              Description
              <textarea
                rows={3}
                maxLength={1200}
                value={record.description}
                onChange={(event) =>
                  setRecord({
                    ...record,
                    description: event.target.value,
                  })
                }
              />
            </label>

            <label className="wide">
              Evidence URL (optional, HTTPS)
              <input
                type="url"
                value={record.evidenceUrl}
                onChange={(event) =>
                  setRecord({
                    ...record,
                    evidenceUrl: event.target.value,
                  })
                }
              />
            </label>
          </div>

          <button className="gold-button">
            <Plus size={15} /> ADD RECORD
          </button>
        </form>

        <div className="passport-record-list">
          {data.records.map((item) => (
            <article
              className="passport-record"
              key={item.id}
            >
              <div>
                <b>{item.title}</b>
                <span>
                  {item.type} · {item.issuer || "No issuer listed"}
                </span>
                {item.description && (
                  <small>{item.description}</small>
                )}
              </div>

              <span className="record-status">
                {item.verificationStatus.replace(/_/g, " ")}
              </span>

              <button
                className="icon-button"
                title="Remove record"
                onClick={async () => {
                  await req(`/passport/records/${item.id}`, {
                    method: "DELETE",
                  });
                  await load();
                }}
              >
                <Trash2 size={16} />
              </button>
            </article>
          ))}

          {!data.records.length && (
            <p className="muted">
              Your career records will appear here.
            </p>
          )}
        </div>
      </section>

      <section className="panel profile-panel">
        <div className="panel-head">
          <div>
            <div className="eyebrow">
              CONSENT / PORTABILITY
            </div>
            <h3>Sharing permissions</h3>
          </div>
          <LockKeyhole size={18} />
        </div>

        <p className="muted">
          Grant an institute, Areté or partner temporary
          access to selected Passport sections. Your active
          Kyron coach has access only while your coaching
          relationship remains active.
        </p>

        <form onSubmit={create}>
          <div className="form-grid">
            <label>
              Recipient name
              <input
                required
                minLength={2}
                maxLength={120}
                value={grant.recipientName}
                onChange={(event) =>
                  setGrant({
                    ...grant,
                    recipientName: event.target.value,
                  })
                }
              />
            </label>

            <label>
              Recipient type
              <select
                value={grant.recipientType}
                onChange={(event) =>
                  setGrant({
                    ...grant,
                    recipientType: event.target.value,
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
                min="1"
                max="90"
                value={grant.validDays}
                onChange={(event) =>
                  setGrant({
                    ...grant,
                    validDays: Number(event.target.value),
                  })
                }
              />
            </label>

            <div className="wide passport-pathways">
              <label>
                <input
                  type="checkbox"
                  checked={grant.profile}
                  onChange={(event) =>
                    setGrant({
                      ...grant,
                      profile: event.target.checked,
                    })
                  }
                />
                Profile
              </label>

              <label>
                <input
                  type="checkbox"
                  checked={grant.records}
                  onChange={(event) =>
                    setGrant({
                      ...grant,
                      records: event.target.checked,
                    })
                  }
                />
                Records
              </label>
            </div>
          </div>

          <button className="gold-button">
            CREATE CONSENT LINK
          </button>
        </form>

        {shareToken && (
          <div className="integration-banner">
            <b>
              Copy this one-time token now. It will not be
              shown again.
            </b>

            <code className="share-token">{shareToken}</code>

            <button
              className="secondary-button"
              onClick={() =>
                navigator.clipboard?.writeText(shareToken)
              }
            >
              <Copy size={14} /> COPY TOKEN
            </button>
          </div>
        )}

        {data.shares.map((share) => (
          <article
            className="passport-record"
            key={share.id}
          >
            <div>
              <b>{share.recipientName}</b>
              <span>
                {share.recipientType} ·{" "}
                {share.scopes.join(", ")} · expires{" "}
                {new Date(share.expiresAt).toLocaleDateString()}
              </span>
            </div>

            {share.revokedAt ? (
              <span className="muted">Revoked</span>
            ) : (
              <button
                className="secondary-button"
                onClick={() => revoke(share.id)}
              >
                REVOKE
              </button>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}

function PageHead({
  eyebrow,
  title,
  desc,
}: {
  eyebrow: string;
  title: string;
  desc: string;
}) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
    </div>
  );
}