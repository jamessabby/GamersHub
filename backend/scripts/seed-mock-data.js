// Fills an empty GamersHub database with demo data. Run once: node scripts/seed-mock-data.js
// Needs SEED_PASSWORD (shared by every demo account) in backend/.env. SEED_LOGIN_EMAIL should be an
// inbox you can read: the superadmin, one admin and one player use it so MFA codes reach you.
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const bcrypt = require("bcrypt");
const { generateBase32Secret } = require("../src/auth/totp.util");
const { sql, pool, poolConnect } = require("../src/config/db");

const SCHOOL = "De La Salle University - Dasmarinas";
const BANNER_DIR = "/seed-assets/teams";
// Stream thumbnails are used by the static frontend as-is, so they need the backend origin, not a bare path.
const ASSET_ORIGIN = process.env.PUBLIC_API_URL || "https://gamershub-api.onrender.com";

// Fixed seed so a re-seed after a table reset produces the same feed.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(2026);
const pick = (items, count) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
};

const dayOffset = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};
const hoursAgo = (hours) => new Date(Date.now() - hours * 3600 * 1000);

async function run(tx, text, params = {}) {
  const request = new sql.Request(tx);
  for (const [name, value] of Object.entries(params)) {
    request.input(name, value);
  }
  return request.query(text);
}

const PLAYERS = [
  ["shadowfang", "Miguel", "Santos", "ShadowFang", "Mobile Legends: Bang Bang", "BS Computer Science - 3rd Year", "Looking for a squad", true],
  ["ryuuji", "Ryan", "Dizon", "Ryuuji", "Valorant", "BS Information Technology - 2nd Year", "Grinding ranked"],
  ["kiara_plays", "Kiara", "Mendoza", "KiaraPlays", "Mobile Legends: Bang Bang", "BS Psychology - 2nd Year", "Streaming tonight"],
  ["nightowl", "Carlo", "Ramos", "NightOwl", "Valorant", "BS Computer Engineering - 4th Year", "In queue"],
  ["zephyr", "Zeke", "Villar", "Zephyr", "Wild Rift", "BS Accountancy - 1st Year", "Open for scrims"],
  ["lunaticx", "Luna", "Bautista", "LunaticX", "Mobile Legends: Bang Bang", "BS Multimedia Arts - 3rd Year", "Grinding ranked"],
  ["blazeking", "Jerome", "Aquino", "BlazeKing", "Dota 2", "BS Civil Engineering - 3rd Year", "Offline"],
  ["pixelpaola", "Paola", "Fernandez", "PixelPaola", "Valorant", "BS Communication - 2nd Year", "Open for scrims"],
  ["ironclad", "Ian", "Cruz", "Ironclad", "Mobile Legends: Bang Bang", "BS Business Administration - 4th Year", "Team captain"],
  ["mochi_mage", "Mika", "Torres", "MochiMage", "Wild Rift", "BS Nursing - 1st Year", "In queue"],
  ["vexx", "Vince", "Lopez", "Vexx", "Valorant", "BS Information Systems - 3rd Year", "Grinding ranked"],
  ["ember_ph", "Ethan", "Lim", "Ember", "Mobile Legends: Bang Bang", "BS Electronics Engineering - 2nd Year", "Looking for a squad"],
];

const STAFF = [
  ["gh_superadmin", "Sofia", "Navarro", "SuperAdmin", "superadmin"],
  ["gh_admin_ops", "Nina", "Delos Reyes", "OpsAdmin", "admin"],
  ["gh_admin_mod", "Paolo", "Rivera", "ModAdmin", "admin"],
];

const POSTS = [
  ["shadowfang", "Anyone up for scrims tonight? Looking for two more for a 5-stack, Epic and above.", 70],
  ["gh_admin_ops", "Reminder: registration for the Valorant Campus Showdown is open until the end of the month. Teams of five, one captain per team.", 62],
  ["kiara_plays", "Going live later with ranked grind. Come hang out in chat and bring your hot takes on the new patch.", 55],
  ["ironclad", "GG to everyone who joined the freshmen scrim. Our draft was rough but the late-game teamfights were clean.", 48],
  ["nightowl", "Hot take: a smoke at the right time beats any ult. Still waiting for someone to prove me wrong in customs.", 40],
  ["pixelpaola", "Finally hit my rank goal this season. Thanks to the squad for the patience and the late-night queues.", 33],
  ["gh_admin_mod", "Friendly reminder to keep match chat respectful. Reports are reviewed within 24 hours.", 27],
  ["lunaticx", "Who is watching the Invitational finals this weekend? Calling it now: the lowest seed takes a map off the favorites.", 21],
  ["zephyr", "Looking for a Wild Rift duo for the Inter-School Clash. Main support, flexible on lane.", 14],
  ["vexx", "Aim routine that finally worked for me: 15 minutes of range, one deathmatch, then straight into ranked.", 9],
  ["ember_ph", "New to the org and already addicted to the Rookie Cup replays. Any tips for a first-time bracket player?", 5],
  ["mochi_mage", "Stream schedule this week is up on my profile. See you in the lobby.", 2],
];

const COMMENTS = [
  "Count me in, send the invite.",
  "GG, that last fight was insane.",
  "Same here, the new patch changed everything.",
  "Following this, would love to see more.",
  "Let us run it back this weekend.",
  "That is the best advice I have read all week.",
  "Hyped for this one.",
  "Respect, well played.",
  "I will be there, save me a slot.",
  "Totally agree with this.",
];

const FRIEND_PAIRS = [
  ["shadowfang", "ironclad", "accepted"], ["shadowfang", "lunaticx", "accepted"], ["shadowfang", "kiara_plays", "accepted"],
  ["ryuuji", "nightowl", "accepted"], ["ryuuji", "vexx", "accepted"], ["pixelpaola", "vexx", "accepted"],
  ["zephyr", "mochi_mage", "accepted"], ["ember_ph", "shadowfang", "pending"], ["blazeking", "ironclad", "pending"],
  ["kiara_plays", "lunaticx", "accepted"], ["nightowl", "pixelpaola", "accepted"], ["mochi_mage", "ember_ph", "pending"],
];

const TEAMS = [
  { key: "bren", name: "AP Bren", file: "bren.jpg", manager: "Team Manager - AP Bren" },
  { key: "evos", name: "EVOS Esports", file: "evos.jpg", manager: "Team Manager - EVOS" },
  { key: "onic", name: "ONIC Philippines", file: "onic.jpg", manager: "Team Manager - ONIC" },
  { key: "knight", name: "Knight Esports", file: "knights.jpg", manager: "Team Manager - Knight" },
  { key: "viking", name: "Viking Esports", file: "vikings.jpg", manager: "Team Manager - Viking" },
  { key: "legends", name: "Legends Esports", file: "legends.jpg", manager: "Team Manager - Legends" },
];

// [teamA, teamB, dayOffset, "HH:MM:SS", scoreA, scoreB]; null scores mean not played yet.
const INVITATIONAL_MATCHES = [
  ["bren", "evos", -9, "14:00:00", 2, 1], ["onic", "knight", -8, "16:00:00", 2, 0],
  ["viking", "legends", -6, "14:00:00", 1, 2], ["bren", "onic", -5, "18:00:00", 0, 2],
  ["evos", "knight", -3, "14:00:00", 2, 0], ["legends", "bren", -2, "16:00:00", 1, 2],
  ["onic", "evos", 1, "15:00:00", null, null], ["knight", "viking", 2, "14:00:00", null, null],
  ["bren", "viking", 4, "16:00:00", null, null], ["legends", "onic", 5, "18:00:00", null, null],
  ["evos", "viking", 8, "14:00:00", null, null], ["knight", "legends", 9, "16:00:00", null, null],
];
const ROOKIE_MATCHES = [
  ["knight", "viking", -58, "14:00:00", 2, 1], ["legends", "evos", -57, "14:00:00", 0, 2],
  ["knight", "legends", -55, "16:00:00", 2, 0], ["viking", "evos", -54, "16:00:00", 1, 2],
  ["knight", "evos", -50, "18:00:00", 1, 2], ["viking", "legends", -49, "18:00:00", 2, 0],
];

const EVENTS = [
  ["Freshmen Welcome Scrims", "Community", "Open scrims for first-year students. Bring your squad or get matched on the spot.", 3, "18:00:00", "Esports Lab, Engineering Building"],
  ["Campus Game Night", "Social", "Casual customs and board games. No rank pressure, just good company.", 5, "19:00:00", "Student Lounge"],
  ["Valorant Aim Training Workshop", "Workshop", "Crosshair placement, warmup routines and deathmatch drills led by veteran players.", 7, "16:00:00", "Computer Laboratory 2"],
  ["Esports Career Talk", "Seminar", "Panel on breaking into esports: shoutcasting, event operations, content and team management.", 10, "14:00:00", "University Auditorium"],
  ["Invitational Finals Watch Party", "Watch Party", "Big-screen viewing of the MLBB Open finals with prizes for the best predictions.", 14, "15:00:00", "University Gymnasium"],
  ["Rookie Cup Awarding Ceremony", "Ceremony", "Recognition of the Rookie Cup champions and most valuable players.", -40, "17:00:00", "University Gymnasium"],
];

async function main() {
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error("Set SEED_PASSWORD (at least 8 characters) in backend/.env before seeding.");
  }
  const loginEmail = (process.env.SEED_LOGIN_EMAIL || "").trim().toLowerCase();
  if (!loginEmail) {
    console.warn("SEED_LOGIN_EMAIL is not set: demo accounts get placeholder emails, so MFA codes will not reach you.");
  }

  await poolConnect;
  const existing = await pool.request().query("SELECT TOP 1 USERID FROM dbo.USERS WHERE USERNAME = 'gh_superadmin'");
  if (existing.recordset.length) {
    console.log("Already seeded (gh_superadmin exists). Nothing to do.");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const tx = new sql.Transaction(pool);
  await tx.begin();

  try {
    const ids = {};
    const emailFor = (username, demo) => (demo && loginEmail ? loginEmail : `${username}@gamershub.example`);

    const allUsers = [
      ...STAFF.map(([username, first, last, ign, role]) => ({ username, first, last, ign, role, game: "Valorant", course: "Student Affairs", status: "Managing the platform", demo: username !== "gh_admin_mod" })),
      ...PLAYERS.map(([username, first, last, ign, game, course, status, demo], index) => ({ username, first, last, ign, role: "user", game, course, status, demo: Boolean(demo), index })),
    ];

    for (const [position, u] of allUsers.entries()) {
      const created = await run(tx, `
        INSERT INTO dbo.USERS (USERNAME, EMAIL, PASSWORD_HASH, MFA_SECRET, USER_ROLE, AUTH_PROVIDER, MFA_ENROLLED, IS_ACTIVE, CREATED_AT)
        OUTPUT INSERTED.USERID AS userId
        VALUES (@username, @email, @hash, @secret, @role, 'local', 0, 1, @createdAt)`, {
        username: u.username, email: emailFor(u.username, u.demo), hash: passwordHash,
        secret: generateBase32Secret(), role: u.role, createdAt: hoursAgo(24 * (90 - position * 3)),
      });
      ids[u.username] = created.recordset[0].userId;

      await run(tx, `
        INSERT INTO dbo.USER_PROFILE (USERID, STUDENT_ID, FIRST_NAME, LAST_NAME, DATE_OF_BIRTH, IN_GAME_NAME, EMAIL, SCHOOL, PRIMARY_GAME, COURSE_YEAR, ACTIVITY_STATUS)
        VALUES (@userId, @studentId, @first, @last, @dob, @ign, @email, @school, @game, @course, @status)`, {
        userId: ids[u.username], studentId: `2023-${10100 + position}`, first: u.first, last: u.last,
        dob: `${2002 + (position % 4)}-0${1 + (position % 9)}-1${position % 9}`, ign: u.ign,
        email: emailFor(u.username, u.demo), school: SCHOOL, game: u.game, course: u.course, status: u.status,
      });
    }

    const playerNames = PLAYERS.map((p) => p[0]);
    const everyone = [...playerNames, "gh_admin_ops", "gh_admin_mod"];

    for (const [a, b, status] of FRIEND_PAIRS) {
      await run(tx, "INSERT INTO dbo.FRIENDS (USERA_ID, USERB_ID, STATUS) VALUES (@a, @b, @status)", { a: ids[a], b: ids[b], status });
    }

    const reactionTypes = ["like", "like", "like", "love", "wow"];
    for (const [author, content, postedHoursAgo] of POSTS) {
      const created = await run(tx, `
        INSERT INTO dbo.POST (USER_ID, CONTENT, LIKE_COUNT, CREATED_AT)
        OUTPUT INSERTED.POST_ID AS postId
        VALUES (@userId, @content, 0, @createdAt)`, { userId: ids[author], content, createdAt: hoursAgo(postedHoursAgo) });
      const postId = created.recordset[0].postId;

      const reactors = pick(everyone.filter((name) => name !== author), 3 + Math.floor(random() * 6));
      for (const reactor of reactors) {
        await run(tx, "INSERT INTO dbo.POST_REACTION (POST_ID, USER_ID, REACTION_TYPE) VALUES (@postId, @userId, @type)", {
          postId, userId: ids[reactor], type: reactionTypes[Math.floor(random() * reactionTypes.length)],
        });
      }
      await run(tx, "UPDATE dbo.POST SET LIKE_COUNT = @count WHERE POST_ID = @postId", { count: reactors.length, postId });

      const commenters = pick(everyone, Math.floor(random() * 4));
      for (const [offset, commenter] of commenters.entries()) {
        await run(tx, "INSERT INTO dbo.POST_COMMENT (POST_ID, USER_ID, MESSAGE, CREATED_AT) VALUES (@postId, @userId, @message, @createdAt)", {
          postId, userId: ids[commenter], message: COMMENTS[Math.floor(random() * COMMENTS.length)],
          createdAt: hoursAgo(Math.max(1, postedHoursAgo - 1 - offset)),
        });
      }
    }

    const notifications = [
      ["shadowfang", "friend_request", "New friend request", "EmberPH sent you a friend request.", "/player/profile.html", 3],
      ["shadowfang", "friend_accept", "Friend request accepted", "Ironclad accepted your friend request.", "/player/profile.html", 30],
      ["shadowfang", "tournament_approved", "Registration approved", "Your team was approved for the Valorant Campus Showdown.", "/player/tournaments.html", 12],
      ["kiara_plays", "friend_accept", "Friend request accepted", "LunaticX accepted your friend request.", "/player/profile.html", 20],
    ];
    for (const [username, type, title, body, link, ageHours] of notifications) {
      await run(tx, `
        INSERT INTO dbo.NOTIFICATION (USER_ID, NOTIFICATION_TYPE, TITLE, BODY, LINK_URL, IS_READ, CREATED_AT)
        VALUES (@userId, @type, @title, @body, @link, @isRead, @createdAt)`, {
        userId: ids[username], type, title, body, link, isRead: ageHours > 25 ? 1 : 0, createdAt: hoursAgo(ageHours),
      });
    }

    const tournaments = {};
    const tournamentRows = [
      ["invitational", "GamersHub Invitational: MLBB Open", "Mobile Legends: Bang Bang", -10, 14, "Active", 1, 0],
      ["rookie", "DLSU-D Rookie Cup Season 1", "Mobile Legends: Bang Bang", -60, -45, "Completed", 0, 0],
      ["valorant", "Valorant Campus Showdown", "Valorant", 21, 23, "Registration Open", 1, 15000],
      ["wildrift", "Inter-School Wild Rift Clash", "Wild Rift", 45, 47, "Pending", 0, 0],
    ];
    for (const [key, title, game, start, end, status, isActive, fee] of tournamentRows) {
      const created = await run(tx, `
        INSERT INTO dbo.TOURNAMENT (TITLE, GAME_NAME, START_DATE, END_DATE, STATUS, IS_ACTIVE, REGISTRATION_FEE_AMOUNT)
        OUTPUT INSERTED.TOURNAMENT_ID AS tournamentId
        VALUES (@title, @game, @start, @end, @status, @isActive, @fee)`, {
        title, game, start: dayOffset(start), end: dayOffset(end), status, isActive, fee,
      });
      tournaments[key] = { id: created.recordset[0].tournamentId, fee };
    }

    const teamIds = {};
    for (const team of TEAMS) {
      const created = await run(tx, "INSERT INTO dbo.TEAM (TEAM_NAME) OUTPUT INSERTED.TEAM_ID AS teamId VALUES (@name)", { name: team.name });
      teamIds[team.key] = created.recordset[0].teamId;
    }

    const enrolled = {
      invitational: ["bren", "evos", "onic", "knight", "viking", "legends"],
      rookie: ["knight", "viking", "legends", "evos"],
    };
    const adminId = ids.gh_admin_ops;
    for (const [tournamentKey, teamKeys] of Object.entries(enrolled)) {
      for (const [seed, teamKey] of teamKeys.entries()) {
        const team = TEAMS.find((t) => t.key === teamKey);
        await run(tx, "INSERT INTO dbo.TOURNAMENT_TEAM (TOURNAMENT_ID, TEAM_ID, SEED) VALUES (@tournamentId, @teamId, @seed)", {
          tournamentId: tournaments[tournamentKey].id, teamId: teamIds[teamKey], seed: seed + 1,
        });
        await run(tx, `
          INSERT INTO dbo.TOURNAMENT_REGISTRATION
            (TOURNAMENT_ID, TEAM_NAME, CONTACT_NAME, CONTACT_EMAIL, ROSTER_NOTES, STATUS, PAYMENT_STATUS, TEAM_BANNER_URL, JOIN_CODE, JOIN_CODE_USED, FEE_AMOUNT, REVIEWED_BY, REVIEWED_AT)
          VALUES (@tournamentId, @teamName, @contact, @email, @notes, 'approved', 'paid', @banner, @code, 1, 0, @reviewer, @reviewedAt)`, {
          tournamentId: tournaments[tournamentKey].id, teamName: team.name, contact: team.manager,
          email: `${team.key}@gamershub.example`, notes: "Five-player roster with one substitute.",
          banner: `${BANNER_DIR}/${team.file}`, code: `${team.key.toUpperCase()}-${tournamentKey.slice(0, 3).toUpperCase()}`,
          reviewer: adminId, reviewedAt: hoursAgo(24 * 20),
        });
      }
    }

    const matchIds = {};
    for (const [tournamentKey, matches] of [["invitational", INVITATIONAL_MATCHES], ["rookie", ROOKIE_MATCHES]]) {
      for (const [a, b, offset, time, scoreA, scoreB] of matches) {
        const created = await run(tx, `
          INSERT INTO dbo.MATCH (TOURNAMENT_ID, TEAM_A_ID, TEAM_B_ID, TEAM_A_SCORE, TEAM_B_SCORE, MATCH_DATE, MATCH_TIME)
          OUTPUT INSERTED.MATCH_ID AS matchId
          VALUES (@tournamentId, @teamA, @teamB, @scoreA, @scoreB, @date, @time)`, {
          tournamentId: tournaments[tournamentKey].id, teamA: teamIds[a], teamB: teamIds[b],
          scoreA, scoreB, date: dayOffset(offset), time,
        });
        matchIds[`${tournamentKey}:${a}:${b}`] = created.recordset[0].matchId;
      }
    }

    const statRows = [
      ["invitational:bren:evos", "bren", "Bren Jungler", 9, 2, 11], ["invitational:bren:evos", "evos", "EVOS Mid", 7, 4, 8],
      ["invitational:onic:knight", "onic", "ONIC Gold", 12, 1, 6], ["invitational:onic:knight", "knight", "Knight Roam", 3, 8, 14],
    ];
    for (const [matchKey, teamKey, player, kills, deaths, assists] of statRows) {
      for (const [statKey, statValue] of [["kills", kills], ["deaths", deaths], ["assists", assists]]) {
        await run(tx, `
          INSERT INTO dbo.MATCH_STATS (MATCH_ID, TEAM_ID, PLAYER_NAME, STAT_KEY, STAT_VALUE, ENTERED_BY)
          VALUES (@matchId, @teamId, @player, @key, @value, @enteredBy)`, {
          matchId: matchIds[matchKey], teamId: teamIds[teamKey], player, key: statKey, value: String(statValue), enteredBy: adminId,
        });
      }
    }

    const valorantRegistrations = [
      ["Knight Esports", "knights.jpg", "pending", "unpaid", null, null, ["nightowl", "ryuuji", "vexx", "pixelpaola", "shadowfang"]],
      ["Viking Esports", "vikings.jpg", "approved", "paid", null, "VIK-VAL", ["ironclad", "lunaticx", "ember_ph", "kiara_plays", "zephyr"]],
      ["Legends Esports", "legends.jpg", "rejected", "unpaid", "Payment proof was unreadable. Please resubmit a clear screenshot.", null, ["mochi_mage", "blazeking", "ryuuji", "vexx", "nightowl"]],
      ["Campus Clutch", null, "pending", "paid", null, null, ["pixelpaola", "ryuuji", "nightowl", "vexx", "ember_ph"]],
    ];
    for (const [teamName, file, status, payment, reason, code, roster] of valorantRegistrations) {
      const created = await run(tx, `
        INSERT INTO dbo.TOURNAMENT_REGISTRATION
          (TOURNAMENT_ID, TEAM_NAME, CONTACT_NAME, CONTACT_EMAIL, ROSTER_NOTES, STATUS, REJECTION_REASON, PAYMENT_STATUS, TEAM_BANNER_URL, JOIN_CODE, FEE_AMOUNT, REVIEWED_BY, REVIEWED_AT)
        OUTPUT INSERTED.REGISTRATION_ID AS registrationId
        VALUES (@tournamentId, @teamName, @contact, @email, @notes, @status, @reason, @payment, @banner, @code, @fee, @reviewer, @reviewedAt)`, {
        tournamentId: tournaments.valorant.id, teamName, contact: `Captain of ${teamName}`,
        email: `${teamName.toLowerCase().replace(/[^a-z]+/g, "")}@gamershub.example`, notes: "Five players, no substitutes yet.",
        status, reason, payment, banner: file ? `${BANNER_DIR}/${file}` : null, code, fee: tournaments.valorant.fee,
        reviewer: status === "pending" ? null : adminId, reviewedAt: status === "pending" ? null : hoursAgo(10),
      });
      for (const username of roster) {
        await run(tx, "INSERT INTO dbo.TOURNAMENT_REGISTRATION_PARTICIPANT (REGISTRATION_ID, USERNAME, USER_ID) VALUES (@registrationId, @username, @userId)", {
          registrationId: created.recordset[0].registrationId, username, userId: ids[username],
        });
      }
    }

    for (const [title, category, description, offset, time, venue] of EVENTS) {
      await run(tx, "INSERT INTO dbo.EVENT (TITLE, CATEGORY, DESCRIPTION, EVENT_DATE, EVENT_TIME, VENUE, IS_PUBLISHED) VALUES (@title, @category, @description, @date, @time, @venue, 1)", {
        title, category, description, date: dayOffset(offset), time, venue,
      });
    }

    // No PLAYBACK_URL on purpose: paste a real YouTube link per stream from the admin stream page.
    const streams = [
      ["gh_admin_ops", "LIVE: GamersHub Invitational - AP Bren vs ONIC", "Mobile Legends: Bang Bang", "Live coverage of the Invitational with caster commentary.", "bren.jpg", 1, 342, 0.5, null, "invitational"],
      ["gh_admin_ops", "Rookie Cup Season 1 Finals (Replay)", "Mobile Legends: Bang Bang", "Full replay of the Rookie Cup grand finals.", "knights.jpg", 0, 1280, 24 * 45, 24 * 45 - 3, "rookie"],
      ["gh_admin_mod", "Valorant Scrim Night with the Admins", "Valorant", "Community scrims hosted by the admin team.", "legends.jpg", 0, 210, 24 * 6, 24 * 6 - 2, null],
      ["gh_admin_mod", "Casual Customs - Everyone Welcome", "Mobile Legends: Bang Bang", "Relaxed customs, all ranks welcome.", "vikings.jpg", 1, 57, 1, null, null],
    ];
    const streamIds = [];
    for (const [owner, title, game, description, thumb, isLive, views, startedAgo, endedAgo, tournamentKey] of streams) {
      const created = await run(tx, `
        INSERT INTO dbo.STREAM (USER_ID, STREAM_TITLE, GAME_NAME, STREAM_DESCRIPTION, THUMBNAIL_URL, IS_LIVE, IS_VISIBLE, VIEW_COUNT, STARTED_AT, ENDED_AT, TOURNAMENT_ID)
        OUTPUT INSERTED.STREAM_ID AS streamId
        VALUES (@userId, @title, @game, @description, @thumb, @isLive, 1, @views, @startedAt, @endedAt, @tournamentId)`, {
        userId: ids[owner], title, game, description, thumb: `${ASSET_ORIGIN}${BANNER_DIR}/${thumb}`, isLive, views,
        startedAt: hoursAgo(startedAgo), endedAt: endedAgo == null ? null : hoursAgo(endedAgo),
        tournamentId: tournamentKey ? tournaments[tournamentKey].id : null,
      });
      streamIds.push(created.recordset[0].streamId);
    }
    for (const streamId of streamIds) {
      for (const username of pick(playerNames, 5)) {
        await run(tx, "INSERT INTO dbo.STREAM_REACTION (STREAM_ID, USER_ID) VALUES (@streamId, @userId)", { streamId, userId: ids[username] });
      }
      for (const username of pick(playerNames, 3)) {
        await run(tx, "INSERT INTO dbo.COMMENT (STREAM_ID, USER_ID, MESSAGE, CREATED_AT) VALUES (@streamId, @userId, @message, @createdAt)", {
          streamId, userId: ids[username], message: COMMENTS[Math.floor(random() * COMMENTS.length)], createdAt: hoursAgo(1 + random() * 10),
        });
      }
    }

    const auditRows = [
      ["gh_superadmin", "superadmin", "auth.login_success", "user", "gh_superadmin", 2],
      ["gh_admin_ops", "admin", "auth.login_success", "user", "gh_admin_ops", 5],
      ["gh_admin_ops", "admin", "admin.stream_updated", "stream", streamIds[0], 6],
      ["gh_admin_mod", "admin", "admin.stream_updated", "stream", streamIds[2], 30],
      ["shadowfang", "user", "feed.post_created", "post", "1", 70],
      ["shadowfang", "user", "user.school_verified", "user", "shadowfang", 24 * 30],
      [null, null, "auth.login_failed", "user", "unknown_user", 8],
      ["ironclad", "user", "auth.login_success", "user", "ironclad", 12],
    ];
    for (const [actor, role, action, entityType, entityId, ageHours] of auditRows) {
      await run(tx, `
        INSERT INTO dbo.AUDIT_LOG (ACTOR_USER_ID, ACTOR_ROLE, ACTION_TYPE, ENTITY_TYPE, ENTITY_ID, DETAILS_JSON, CREATED_AT)
        VALUES (@actorId, @role, @action, @entityType, @entityId, @details, @createdAt)`, {
        actorId: actor ? ids[actor] : null, role, action, entityType, entityId: String(entityId),
        details: JSON.stringify({ seeded: true }), createdAt: hoursAgo(ageHours),
      });
    }

    await tx.commit();
    console.log(`Seeded ${allUsers.length} users, ${POSTS.length} posts, ${tournamentRows.length} tournaments, ${TEAMS.length} teams, ${EVENTS.length} events, ${streams.length} streams.`);
    console.log("Log in as gh_superadmin, gh_admin_ops or shadowfang with SEED_PASSWORD.");
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

main()
  .catch((error) => {
    console.error("Seeding failed and was rolled back:", error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.close());
