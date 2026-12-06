/* Slop Interactive Prototype — Vibe Studio opaque-origin sandbox-safe (in-memory state, hash routing, zero external dependencies) */
(function () {
  "use strict";

  const DATA = window.SLOP_DATA;

  const state = {
    route: "home",
    params: {},
    theme: "dark",
    sessionKey: "admin", // admin | contributor | wallet | signedOut
    dataMode: "happy", // happy | loading | empty | stale | error
    reducedMotion: false,
    host: "slop.cash", // slop.cash | slop.tech
    journey: "Contributor", // Contributor | Maintainer
    noticeDismissed: false,
    accountMenuOpen: false,
    protoOpen: false,
    copyState: "ready", // ready | copied | failed
    communityPage: 1,
    contributorQuery: "",
    cycleFilter: { project: "", month: "", state: "" },
    adminTab: "projects", // projects | fees
    feeState: "Due", // Due | SwitchedOff | Recorded | NothingAsked
    feePayOpen: false,
    tracesVisible: 3,
    activityEmail: true,
    digestEmail: false,
    walletSignInEnabled: true,
    wallets: {
      evm: "0x71C7656EC7ab88b098defB751B7401B5f6d89A4e",
      solana: "",
      pendingChange: false,
    },
    setup: {
      step: 0, // 0 Project | 1 Rewards | 2 Review
      repo: "SlopDotCash/example-agent",
      name: "Example Agent",
      description: "Autonomous code verification agent with deterministic sandbox runners.",
      rewardMode: "monthly-pool", // monthly-pool | bounty-only | points-only
      monthlyAmount: "5000",
      asset: "USDC",
      chain: "Base",
      honorSystem: false, // spec: starts unchecked
      closureConsent: false, // spec (Nov 13 2026): starts unchecked
      submissionFee: true,
      wantedIssues: true,
      reportDeposit: true,
      bountyAmount: "25000",
      readiness: {
        authority: "Ready",
        slopbot: "Ready",
        security: "Ready",
        funding: "Missing",
      },
      published: false,
    },
    manage: {
      intakeCap: "150",
      maintainerShare: "10",
      integrationBranch: "develop",
      headline: "Autonomous multi-agent framework in TypeScript",
      honorSystem: false,
      closureConsent: false,
      submissionFee: true,
      wantedIssues: true,
      reportDeposit: true,
      error: "",
      savedNotice: "",
    },
    reportForm: {
      title: "",
      summary: "",
      severity: "Critical",
      submitted: false,
      error: "",
    },
    traceTermsOpen: false,
    tangled: {
      linkedHandle: "",
      input: "",
      error: "",
    },
    standingDeposit: {
      mode: "paid", // paid | due | withdrawing | finished
      payOpen: false,
      confirmWithdraw: false,
      amount: DATA.standingDeposit.quote,
      quoteChanged: false,
    },
    vetting: {
      assessmentId: DATA.vettingEvidence.defaultLookup.assessmentId,
      runId: DATA.vettingEvidence.defaultLookup.runId,
      lookup: {
        assessmentId: DATA.vettingEvidence.defaultLookup.assessmentId,
        runId: DATA.vettingEvidence.defaultLookup.runId,
      },
      findOpen: false,
      selectedSha: null,
      reason: "",
      readError: "",
      readStatus: "",
      readText: null,
    },
    agentKey: { status: "none", suffix: "", revealed: "", confirmRevoke: false, revokedOnce: false },
    checksOptIn: { enabled: false, kinds: { "change-review": false, "manual-qa": false, "device-test": false, accessibility: false, usability: false } },
    checkForm: { kind: "manual-qa", repo: "", steps: "", expected: "", network: "base", fee: "20.00", shareBps: 8000, error: "" },
    delivery: { verdict: "", notes: "", evidence: "", error: "" },
    disputeReason: "",
    disputeError: "",
    toast: "",
    toastTimer: null,
    campaignText: "",
    campaignTimer: null,
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    state.toast = msg;
    renderToast();
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      state.toast = "";
      renderToast();
    }, 2400);
  }

  function renderToast() {
    var existing = document.getElementById("slop-toast");
    if (!state.toast) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      existing = document.createElement("div");
      existing.id = "slop-toast";
      existing.className = "toast";
      existing.setAttribute("role", "status");
      existing.setAttribute("aria-live", "polite");
      document.body.appendChild(existing);
    }
    existing.textContent = state.toast;
  }

  function logoSvg(sizePx, inverse) {
    var tile = inverse ? "var(--primary-foreground)" : "var(--primary)";
    var ink = inverse ? "var(--primary)" : "var(--primary-foreground)";
    return (
      '<svg width="' + sizePx + '" height="' + sizePx + '" viewBox="0 0 64 64" aria-hidden="true" style="flex-shrink:0">' +
      '<rect width="64" height="64" rx="6" fill="' + tile + '"/>' +
      '<g transform="translate(4.5 4) scale(0.86)">' +
      '<path d="M44 18C40 12 22 11 21 22C20 32 44 31 43 42C42 53 24 53 19 46" fill="none" stroke="' + ink + '" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path fill="' + ink + '" d="M16 46h6v9a3 3 0 0 1-6 0ZM25 51h6v7a3 3 0 0 1-6 0ZM34.5 49.5h5v5.5a2.5 2.5 0 0 1-5 0ZM41 18h6v10a3 3 0 0 1-6 0ZM28.9 13.6h5v6.5a2.5 2.5 0 0 1-5 0Z"/>' +
      "</g></svg>"
    );
  }

  function iconSvg(name, size) {
    var s = size || 16;
    var paths = {
      arrow: '<path d="M5 12h14M13 5l7 7-7 7"/>',
      chevronRight: '<path d="m9 18 6-6-6-6"/>',
      chevronDown: '<path d="m6 9 6 6 6-6"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
      wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 12h4"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      check: '<path d="M20 6 9 17l-5-5"/>',
      x: '<path d="M18 6 6 18M6 6l12 12"/>',
      inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
      flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
      sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
      lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
      receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
      coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/>',
      external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
      terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
      alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
      download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
      clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
      key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
      userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
    };
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (paths[name] || paths.arrow) +
      "</svg>"
    );
  }

  function currentSession() {
    return DATA.sessions[state.sessionKey] || DATA.sessions.signedOut;
  }

  function originUrl() {
    return "https://" + state.host;
  }

  function promptFor(path) {
    return "Read " + originUrl() + path + " and follow it.";
  }

  var TERMS_ROUTE_NAMES = {
    referrals: true,
    buyback: true,
    "october-allocation": true,
    privacy: true,
    "secure-your-repo": true,
    "sponsored-pools": true,
  };

  function parseHash(rawHash) {
    var raw = (rawHash || "").replace(/^#\/?/, "");
    if (!raw) return { route: "home", params: {} };

    var subHash = "";
    var hashIdx = raw.indexOf("#");
    if (hashIdx >= 0) {
      subHash = raw.slice(hashIdx + 1);
      raw = raw.slice(0, hashIdx);
    }

    var queryStr = "";
    var qIdx = raw.indexOf("?");
    if (qIdx >= 0) {
      queryStr = raw.slice(qIdx + 1);
      raw = raw.slice(0, qIdx);
    }

    var query = new URLSearchParams(queryStr);
    var withX = query.has("x");
    var securitySettings = subHash === "security-settings";

    var parts = raw.split("/").filter(Boolean);
    if (parts.length === 0) return { route: "home", params: {} };

    // Canonical redirects per spec/app/index.md
    if (parts.length === 1 && parts[0] === "wallet") {
      return { route: "account", params: { section: "wallets" } };
    }
    if (parts.length === 1 && parts[0] === "verification") {
      return { route: "how-it-works", params: {} };
    }
    if (parts.length === 1 && parts[0] === "projects") {
      return { route: "home", params: {} };
    }
    if (parts.length === 1 && parts[0] === "points" && withX) {
      return { route: "account", params: { section: "" } };
    }
    if (
      parts.length === 3 &&
      parts[0] === "projects" &&
      parts[2] === "manage" &&
      securitySettings
    ) {
      parts = ["projects", parts[1], "security"];
    } else if (
      parts.length === 4 &&
      parts[0] === "projects" &&
      parts[2] === "manage" &&
      parts[3] === "security-settings"
    ) {
      parts = ["projects", parts[1], "security"];
    } else if (
      parts.length === 3 &&
      parts[0] === "projects" &&
      (parts[2] === "funding" || parts[2] === "awards")
    ) {
      parts = ["projects", parts[1]];
    }

    var first = parts[0];
    var second = parts[1] || "";
    var third = parts[2] || "";
    var fourth = parts[3] || "";

    if (first === "home" && parts.length === 1) return { route: "home", params: {} };
    if (first === "how-it-works" && parts.length === 1) return { route: "how-it-works", params: {} };
    if (first === "sponsors" && parts.length === 1) return { route: "sponsors", params: {} };
    if (first === "points" && parts.length === 1) return { route: "points", params: {} };
    if (first === "account") return { route: "account", params: { section: second || subHash || "" } };
    if (first === "login" && parts.length === 1) return { route: "login", params: {} };
    if (first === "earnings" && parts.length === 1) return { route: "earnings", params: {} };
    if (first === "inbox" && parts.length === 1) return { route: "inbox", params: {} };
    if (first === "admin" && parts.length === 3 && second === "applications" && third) {
      return { route: "admin", params: { tab: "projects", applicationId: third } };
    }
    if (first === "admin") return { route: "admin", params: { tab: second || "" } };
    if (first === "vetting-evidence" && parts.length === 1) {
      return {
        route: "vetting-evidence",
        params: {
          assessmentId: query.get("assessmentId") || "",
          runId: query.get("runId") || "",
        },
      };
    }
    if (first === "security" && parts.length === 1) return { route: "security", params: {} };
    if (first === "requested" && parts.length === 1) return { route: "requested", params: {} };
    if (first === "deposit" && parts.length === 1) return { route: "deposit", params: {} };
    if (first === "record" && parts.length === 1) return { route: "record", params: {} };
    if (first === "receipts" && parts.length === 1) return { route: "receipts", params: { anchor: subHash } };
    if (parts.length === 1 && TERMS_ROUTE_NAMES[first]) {
      return { route: "terms", params: { name: first } };
    }
    if (first === "checks" && parts.length === 1) return { route: "checks", params: {} };
    if (first === "checks" && parts.length === 2 && second === "new") return { route: "check-new", params: {} };
    if (first === "checks" && parts.length === 2 && second) return { route: "check-detail", params: { id: second } };
    if (first === "cycles" && parts.length === 1) return { route: "cycles", params: {} };
    if (first === "cycles" && parts.length === 3) return { route: "cycle-detail", params: { projectId: second, cycleId: third } };
    if (first === "contributors" && parts.length === 2 && second) return { route: "profile", params: { login: second } };
    if (first === "projects" && parts.length === 2 && second === "new") return { route: "new-project", params: {} };
    if (first === "projects" && parts.length === 3 && second && third === "manage") return { route: "manage-project", params: { slug: second } };
    if (first === "projects" && parts.length === 3 && second && third === "security") return { route: "security-program", params: { slug: second } };
    if (first === "projects" && parts.length === 2 && second) return { route: "project", params: { slug: second } };
    if (first === "fee" && parts.length === 3 && second === "report" && third) return { route: "fee-report", params: { caseId: third } };
    if (first === "fee" && parts.length === 4) return { route: "fee", params: { owner: second, repo: third, number: fourth } };
    return { route: "not-found", params: { raw: raw } };
  }

  function go(hash) {
    state.accountMenuOpen = false;
    var next = hash.startsWith("#") ? hash : "#" + hash;
    if (window.location.hash !== next) {
      window.location.hash = next;
    } else {
      applyRoute(next);
    }
  }

  function applyRoute(rawHash) {
    var parsed = parseHash(rawHash);
    state.route = parsed.route;
    state.params = parsed.params;
    state.copyState = "ready";
    if (state.route === "vetting-evidence" && parsed.params.assessmentId && parsed.params.runId) {
      state.vetting.assessmentId = parsed.params.assessmentId;
      state.vetting.runId = parsed.params.runId;
      state.vetting.lookup = { assessmentId: parsed.params.assessmentId, runId: parsed.params.runId };
      state.vetting.findOpen = false;
    }
    if (state.route === "home") {
      startCampaignLoop();
    } else {
      stopCampaignLoop();
    }
    render();
    window.scrollTo(0, 0);
  }

  // Campaign heading typewriter loop matching spec/frontend/presentation.md timings
  var campaignStepIdx = 0;
  var campaignCharIdx = 0;
  var campaignDeleting = false;

  function stopCampaignLoop() {
    if (state.campaignTimer) {
      clearTimeout(state.campaignTimer);
      state.campaignTimer = null;
    }
  }

  function startCampaignLoop() {
    stopCampaignLoop();
    var c = DATA.campaigns[state.journey];
    if (state.reducedMotion || c.actions.length <= 1) {
      state.campaignText = c.actions[0];
      updateCampaignDom();
      return;
    }
    campaignStepIdx = 0;
    campaignCharIdx = c.actions[0].length;
    campaignDeleting = false;
    state.campaignText = c.actions[0];
    updateCampaignDom();
    scheduleCampaignTick(2400);
  }

  function scheduleCampaignTick(delay) {
    stopCampaignLoop();
    state.campaignTimer = setTimeout(function () {
      var c = DATA.campaigns[state.journey];
      if (state.reducedMotion || state.route !== "home" || c.actions.length <= 1) return;
      var target = c.actions[campaignStepIdx];
      if (!campaignDeleting) {
        if (campaignCharIdx < target.length) {
          campaignCharIdx += 1;
          state.campaignText = target.slice(0, campaignCharIdx);
          updateCampaignDom();
          scheduleCampaignTick(55);
        } else {
          campaignDeleting = true;
          scheduleCampaignTick(2400);
        }
      } else {
        if (campaignCharIdx > 0) {
          campaignCharIdx -= 1;
          state.campaignText = target.slice(0, campaignCharIdx);
          updateCampaignDom();
          scheduleCampaignTick(30);
        } else {
          campaignDeleting = false;
          campaignStepIdx = (campaignStepIdx + 1) % c.actions.length;
          scheduleCampaignTick(220);
        }
      }
    }, delay);
  }

  function updateCampaignDom() {
    var el = document.getElementById("campaign-live-text");
    if (el) el.textContent = state.campaignText;
  }

  function triggerCopy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          state.copyState = "copied";
          render();
          showToast("Copied prompt to clipboard");
          setTimeout(function () {
            if (state.copyState === "copied") {
              state.copyState = "ready";
              render();
            }
          }, 1600);
        },
        function () {
          state.copyState = "copied";
          render();
          showToast("Prompt copied (sandbox preview)");
          setTimeout(function () {
            if (state.copyState === "copied") {
              state.copyState = "ready";
              render();
            }
          }, 1600);
        }
      );
    } else {
      state.copyState = "copied";
      render();
      showToast("Prompt copied (sandbox preview)");
      setTimeout(function () {
        if (state.copyState === "copied") {
          state.copyState = "ready";
          render();
        }
      }, 1600);
    }
  }

  function renderHeader() {
    var session = currentSession();
    var dot = state.host.indexOf(".");
    var hostHtml =
      dot >= 0
        ? esc(state.host.slice(0, dot)) + '<span class="dot">.</span>' + esc(state.host.slice(dot + 1))
        : esc(state.host);

    var accountHtml = "";
    if (session.status !== "signedIn") {
      if (state.route !== "login") {
        accountHtml =
          '<a href="#login" class="btn btn-inverse btn-sm" data-proto-id="header-login">Log in</a>';
      }
    } else {
      var unread = DATA.inboxNotices.filter(function (n) { return n.unread; }).length;
      accountHtml =
        '<div class="account-menu-wrap" data-proto-id="header-account-menu">' +
        '<button type="button" class="account-trigger" data-action="toggle-account-menu" aria-expanded="' + String(state.accountMenuOpen) + '">' +
        '<span class="avatar-circle">' + esc(session.avatarInitials) + "</span>" +
        "<span>@" + esc(session.githubLogin) + (session.wallet ? " (wallet)" : "") + "</span>" +
        iconSvg("chevronDown", 14) +
        "</button>" +
        (state.accountMenuOpen
          ? '<div class="account-dropdown" role="menu" data-proto-id="account-dropdown">' +
            '<div class="account-dropdown-head"><strong>@' + esc(session.githubLogin) + "</strong>" + (session.wallet ? "Wallet session (restricted)" : session.admin ? "GitHub · Admin" : "GitHub member") + "</div>" +
            '<a class="menu-item" href="#contributors/' + esc(session.githubLogin) + '" data-proto-id="menu-profile">View profile</a>' +
            '<a class="menu-item" href="#inbox" data-proto-id="menu-inbox"><span>Inbox</span>' + (unread > 0 ? '<span class="chip chip-info">' + unread + "</span>" : "") + "</a>" +
            '<a class="menu-item" href="#earnings" data-proto-id="menu-payouts">Payouts</a>' +
            (session.wallet ? "" : '<a class="menu-item" href="#checks" data-proto-id="menu-human-checks">Human checks</a>') +
            '<a class="menu-item" href="#account" data-proto-id="menu-settings">Settings</a>' +
            '<a class="menu-item" href="#security" data-proto-id="menu-security-cases">Security cases</a>' +
            (session.admin ? '<a class="menu-item" href="#admin" data-proto-id="menu-admin">Admin</a>' : "") +
            '<button type="button" class="menu-item menu-item-danger" data-action="sign-out" data-proto-id="menu-sign-out">Sign out</button>' +
            "</div>"
          : "") +
        "</div>";
    }

    return (
      '<header class="site-header" data-proto-id="site-header">' +
      '<div class="shell site-header-inner">' +
      '<a href="#home" class="brand-link" aria-label="Slop home" data-proto-id="header-brand">' +
      logoSvg(36, false) +
      '<span class="brand-wordmark">' + hostHtml + "</span>" +
      "</a>" +
      '<div class="header-right">' +
      '<a href="#how-it-works" class="btn btn-outline btn-sm" data-proto-id="header-how-it-works">How It Works</a>' +
      accountHtml +
      "</div></div></header>"
    );
  }

  function renderFooter() {
    var home = state.route === "home";
    return (
      '<footer class="site-footer' + (home ? "" : " compact") + '" data-proto-id="site-footer">' +
      '<div class="shell site-footer-inner">' +
      '<div style="display:flex;align-items:center;gap:0.85rem">' +
      logoSvg(home ? 84 : 40, true) +
      '<span class="mono" style="font-size:13px;font-weight:700;opacity:0.85">' + esc(state.host) + "</span>" +
      "</div>" +
      '<nav aria-label="Community" class="footer-nav" data-proto-id="footer-links">' +
      '<a href="#sponsors">Fund a project</a>' +
      '<a href="#points">Contributors</a>' +
      '<a href="#cycles">Payment cycles</a>' +
      '<a href="#requested">Requested repos</a>' +
      '<a href="#record">Public record</a>' +
      '<a href="mailto:hello@slop.cash">hello@slop.cash</a>' +
      "</nav></div></footer>"
    );
  }

  function renderSignInInPlace(purpose) {
    return (
      '<div class="card-panel" data-proto-id="sign-in-in-place">' +
      '<h2 class="section-h2">Sign in required</h2>' +
      '<p class="muted-text">' + esc(purpose || "Sign in with GitHub to access this private destination. Your URL stays in place while private reads stay disabled.") + "</p>" +
      '<div class="row-wrap">' +
      '<button type="button" class="btn btn-sm" data-action="quick-signin-contributor" data-proto-id="signin-github-btn">Sign in with GitHub</button>' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="quick-signin-wallet" data-proto-id="signin-wallet-btn">Sign in with payout wallet</button>' +
      '<a href="#login" class="btn btn-outline btn-sm">Open login page</a>' +
      "</div></div>"
    );
  }

  function renderDataBanner() {
    if (state.dataMode === "stale") {
      return (
        '<div class="alert alert-warn" role="status" data-proto-id="state-stale-banner">' +
        '<span>Showing cached registry snapshot (stale · generated 9h ago). Live refresh pending.</span>' +
        '<button type="button" class="btn btn-outline btn-xs" data-action="set-data-happy">Retry</button>' +
        "</div>"
      );
    }
    if (state.dataMode === "error") {
      return (
        '<div class="alert alert-destructive" role="alert" data-proto-id="state-error-banner">' +
        '<span>Discovery read failed. Contribution and private report entry points stay available.</span>' +
        '<button type="button" class="btn btn-outline btn-xs" data-action="set-data-happy">Try again</button>' +
        "</div>"
      );
    }
    return "";
  }

  function renderSkeletonList(count) {
    var out = '<div style="display:flex;flex-direction:column;gap:0.85rem" aria-busy="true" data-proto-id="state-loading-skeleton">';
    for (var i = 0; i < (count || 4); i++) {
      out += '<div class="skeleton-block" style="height:68px;width:100%"></div>';
    }
    return out + "</div>";
  }

  function renderAgentPrompt(promptText, showOpenIn, skillPath) {
    var copyLabel = state.copyState === "copied" ? "Copied" : state.copyState === "failed" ? "Select text" : "Copy";
    var shortcutsHtml = "";
    if (showOpenIn) {
      shortcutsHtml =
        '<div class="open-in-row" data-proto-id="agent-shortcuts">' +
        "<span>Open in</span>" +
        '<ul class="agent-shortcuts">' +
        DATA.agentShortcuts
          .map(function (s) {
            return (
              '<li><button type="button" class="agent-shortcut-btn" data-action="open-agent" data-agent="' +
              esc(s.agent) +
              '" data-prompt="' +
              esc(promptText) +
              '" data-skill="' +
              esc(skillPath || "/SKILL.md") +
              '" data-proto-id="agent-' +
              esc(s.agent.toLowerCase().replace(/\s+/g, "-")) +
              '">' +
              iconSvg("terminal", 14) +
              esc(s.agent) +
              "</button></li>"
            );
          })
          .join("") +
        "</ul></div>";
    }
    return (
      '<div class="agent-prompt-wrap" data-proto-id="agent-prompt">' +
      '<div class="command-block">' +
      '<code class="command-text">' + esc(promptText) + "</code>" +
      '<button type="button" class="btn btn-sm" data-action="copy-prompt" data-prompt="' + esc(promptText) + '" data-proto-id="copy-prompt-btn">' +
      iconSvg(state.copyState === "copied" ? "check" : "copy", 15) +
      "<span>" + copyLabel + "</span>" +
      "</button>" +
      "</div>" +
      shortcutsHtml +
      "</div>"
    );
  }

  function fundingChip(tag) {
    if (!tag) return "";
    var cls = tag === "Vaulted" ? "chip-ok" : tag === "Promised" ? "chip-gold" : "chip-warn";
    return '<span class="chip ' + cls + '">' + esc(tag) + "</span>";
  }

  // ---------------- VIEW: HOME ----------------
  function renderHome() {
    var campaign = DATA.campaigns[state.journey];
    var promptText = promptFor(campaign.skillPath);
    var visibleAction = state.reducedMotion ? campaign.actions[0] : (state.campaignText || campaign.actions[0]);
    var featured = DATA.projects.filter(function (p) { return p.tier === "featured"; });
    var community = DATA.projects.filter(function (p) { return p.tier === "community"; });
    var offers = DATA.projects.filter(function (p) { return p.securityBounty && p.securityBounty.status === "open"; });

    var noticeHtml = !state.noticeDismissed
      ? '<aside class="sponsored-notice" aria-label="Sponsored pools" data-proto-id="sponsored-pools-notice">' +
        '<div class="shell sponsored-notice-inner">' +
        '<p style="margin:0"><strong>Maintainers:</strong> enter your open-source repo for a treasury-funded pool. Entries close 11 December; holders vote 15 December. ' +
        '<a href="#sponsored-pools" class="text-link">How to enter</a></p>' +
        '<button type="button" class="icon-btn" aria-label="Dismiss sponsored pools notice" data-action="dismiss-notice" data-proto-id="dismiss-notice-btn">' + iconSvg("x", 16) + "</button>" +
        "</div></aside>"
      : "";

    var offersContent = "";
    if (state.dataMode === "loading") {
      offersContent = renderSkeletonList(2);
    } else if (state.dataMode === "empty" || state.dataMode === "error") {
      offersContent =
        '<p class="muted-text" data-proto-id="security-offers-empty">No open bounties. <a href="#projects" class="text-link">Report privately</a> on any project.</p>';
    } else {
      offersContent =
        '<ul class="project-grid" data-proto-id="security-offers-grid">' +
        offers
          .map(function (p) {
            var per = p.securityBounty.eligibility === "critical-loss-of-funds" ? "/ critical finding" : "/ finding";
            return (
              '<li><a href="#projects/' + esc(p.slug) + '/security" class="project-card" data-proto-id="bounty-card-' + esc(p.slug) + '">' +
              '<div class="project-card-head">' +
              '<span class="project-avatar">' + esc(p.name.slice(0, 1)) + "</span>" +
              '<h3 class="project-card-title"><span style="color:var(--primary-hover)">' + iconSvg("shield", 20) + "</span> " + esc(p.name) + "</h3>" +
              '<span class="project-card-arrow">' + iconSvg("arrow", 20) + "</span>" +
              "</div>" +
              '<div class="project-card-body">' +
              '<p class="project-card-desc">' + esc(p.description) + "</p>" +
              '<p class="project-amount-row"><strong class="project-amount">' + esc(p.securityBounty.gross) + '</strong> <span class="project-unit">' + esc(per) + "</span> " + fundingChip("Vaulted") + "</p>" +
              "</div></a></li>"
            );
          })
          .join("") +
        "</ul>";
    }

    var projectsContent = "";
    if (state.dataMode === "loading") {
      projectsContent = renderSkeletonList(4);
    } else if (state.dataMode === "empty") {
      projectsContent = '<p class="muted-text" data-proto-id="projects-empty">No listed projects right now.</p>';
    } else if (state.dataMode === "error") {
      projectsContent = renderDataBanner();
    } else {
      var perPage = 10;
      var totalPages = Math.max(1, Math.ceil(community.length / perPage));
      if (state.communityPage > totalPages) state.communityPage = totalPages;
      var start = (state.communityPage - 1) * perPage;
      var slice = community.slice(start, start + perPage);

      projectsContent =
        (state.dataMode === "stale" ? renderDataBanner() + '<div style="height:1rem"></div>' : "") +
        '<h3 class="tier-title">Featured</h3>' +
        '<ul class="project-grid" data-proto-id="featured-projects-grid">' +
        featured
          .map(function (p) {
            var sublines = [];
            if (p.coversMonths > 0) sublines.push("Covers " + p.coversMonths + " months");
            if (p.maintainerSharePct > 0) sublines.push(p.maintainerSharePct + "% maintainer share");
            if (p.honorSystem) sublines.push("Honor system (not vaulted or guaranteed)");
            if (p.reviewBudget && p.reviewBudget.committed) sublines.push("Review budget: " + p.reviewBudget.funded + " / " + p.reviewBudget.cap);
            return (
              '<li><a href="#projects/' + esc(p.slug) + '" class="project-card" data-proto-id="project-card-' + esc(p.slug) + '">' +
              '<div class="project-card-head">' +
              '<span class="project-avatar">' + esc(p.name.slice(0, 1)) + "</span>" +
              '<h3 class="project-card-title">' + (p.rewardKind === "bounty-only" ? '<span style="color:var(--primary-hover)">' + iconSvg("shield", 20) + "</span>" : "") + esc(p.name) + "</h3>" +
              '<span class="project-card-arrow">' + iconSvg("arrow", 20) + "</span>" +
              "</div>" +
              '<div class="project-card-body">' +
              '<p class="project-card-desc">' + esc(p.description) + "</p>" +
              '<p class="project-amount-row"><strong class="project-amount">' + esc(p.amount) + "</strong>" +
              (p.unit ? '<span class="project-unit">' + esc(p.unit) + "</span>" : "") +
              fundingChip(p.fundingTag) +
              (p.chain ? '<span class="chip">' + esc(p.chain) + "</span>" : "") +
              "</p>" +
              (sublines.length ? '<div style="display:flex;flex-direction:column;gap:0.2rem">' + sublines.map(function (l) { return '<span class="project-subline">' + esc(l) + "</span>"; }).join("") + "</div>" : "") +
              "</div></a></li>"
            );
          })
          .join("") +
        "</ul>" +
        '<div style="margin-top:3rem">' +
        '<h3 class="tier-title">Community</h3>' +
        '<ul class="community-list" data-proto-id="community-projects-list">' +
        slice
          .map(function (p) {
            return (
              '<li class="community-row">' +
              '<a href="#projects/' + esc(p.slug) + '" class="community-row-link" data-proto-id="community-row-' + esc(p.slug) + '">' +
              '<span class="project-avatar project-avatar-sm">' + esc(p.name.slice(0, 1)) + "</span>" +
              '<span class="community-row-info"><strong>' + esc(p.name) + "</strong><small>" + esc(p.description) + "</small></span>" +
              '<span class="community-row-amount"><span>' + esc(p.amount) + (p.unit ? " " + esc(p.unit) : "") + "</span>" +
              '<span class="row-wrap">' + fundingChip(p.fundingTag) + (p.honorSystem ? '<span class="muted-text" style="font-size:11px">Not vaulted</span>' : "") + "</span></span>" +
              '<span style="color:var(--muted-foreground)">' + iconSvg("chevronRight", 18) + "</span>" +
              "</a></li>"
            );
          })
          .join("") +
        "</ul>" +
        '<nav class="pagination" aria-label="Community project pages" data-proto-id="community-pagination">' +
        '<button type="button" class="btn btn-outline btn-xs" data-action="community-prev" ' + (state.communityPage <= 1 ? "disabled" : "") + ">Previous</button>" +
        '<span class="mono muted-text">' + state.communityPage + " / " + totalPages + "</span>" +
        '<button type="button" class="btn btn-outline btn-xs" data-action="community-next" ' + (state.communityPage >= totalPages ? "disabled" : "") + ">Next</button>" +
        "</nav></div>";
    }

    return (
      noticeHtml +
      '<main class="shell" data-proto-id="view-home">' +
      '<section class="home-hero" data-proto-id="home-hero">' +
      '<fieldset class="journey-switch" aria-label="Choose your Slop journey" data-proto-id="journey-switch">' +
      '<button type="button" class="journey-btn" aria-pressed="' + String(state.journey === "Contributor") + '" data-action="set-journey" data-journey="Contributor" data-proto-id="journey-contributor">Contributor</button>' +
      '<button type="button" class="journey-btn" aria-pressed="' + String(state.journey === "Maintainer") + '" data-action="set-journey" data-journey="Maintainer" data-proto-id="journey-maintainer">Maintainer</button>' +
      "</fieldset>" +
      '<h1 class="campaign-heading" aria-label="' + esc(campaign.accessibleHeading) + '" data-proto-id="campaign-heading">' +
      "<span>" + esc(campaign.lead) + "</span>" +
      '<span class="campaign-action"><span id="campaign-live-text">' + esc(visibleAction) + '</span><span class="caret" aria-hidden="true"></span></span>' +
      "</h1>" +
      '<p class="install-lead">Paste into your agent.</p>' +
      renderAgentPrompt(promptText, true, campaign.skillPath) +
      "</section>" +
      '<section id="security-bounties" class="home-section" style="padding-top:0" data-proto-id="home-security-offers">' +
      '<div class="section-heading-row">' +
      '<h2 class="section-title-display">Security bounties</h2>' +
      '<a href="#projects/new" class="btn btn-sm" data-proto-id="add-bounty-btn">' + iconSvg("plus", 16) + " Add a bounty</a>" +
      "</div>" +
      offersContent +
      "</section>" +
      '<section id="projects" class="home-section" style="padding-top:1rem" data-proto-id="home-projects">' +
      '<div class="section-heading-row">' +
      '<h2 class="section-title-display">Projects</h2>' +
      '<a href="#projects/new" class="btn btn-sm" data-proto-id="add-project-btn">' + iconSvg("plus", 16) + " Add a project</a>" +
      "</div>" +
      projectsContent +
      "</section></main>"
    );
  }

  // ---------------- VIEW: PROJECT DETAIL ----------------
  function findProject(slug) {
    return DATA.projects.find(function (p) { return p.slug === slug; }) || DATA.projects[0];
  }

  function renderProjectDetail() {
    var p = findProject(state.params.slug);
    var skillPath = p.cleared ? "/projects/" + p.slug + "/SKILL.md" : "/SKILL.md";
    var work = (p.wantedWork || []).slice().sort(function (a, b) {
      if (a.wanted !== b.wanted) return a.wanted ? -1 : 1;
      if (a.claimed !== b.claimed) return a.claimed ? 1 : -1;
      return 0;
    });

    return (
      '<main class="shell page-main" data-proto-id="view-project">' +
      renderDataBanner() +
      '<div class="page-header">' +
      '<div style="display:flex;align-items:center;gap:1rem">' +
      '<span class="project-avatar">' + esc(p.name.slice(0, 1)) + "</span>" +
      '<div><h1 class="page-title" style="text-transform:uppercase">' + esc(p.name) + '</h1><p class="muted-text" style="margin:0.25rem 0 0">' + esc(p.repo) + "</p></div>" +
      "</div>" +
      '<div class="row-wrap">' +
      '<a href="#projects/' + esc(p.slug) + '/security" class="btn btn-outline btn-sm" data-proto-id="project-security-link">' + iconSvg("shield", 15) + " Security</a>" +
      '<a href="#projects/' + esc(p.slug) + '/manage" class="btn btn-secondary btn-sm" data-proto-id="project-manage-link">' + iconSvg("sliders", 15) + " Manage project</a>" +
      "</div></div>" +
      '<div style="display:flex;flex-direction:column;gap:0.45rem" data-proto-id="project-reward-summary">' +
      (p.fundingState === "PoolWithdrawn"
        ? '<div class="alert alert-warn">Funds were withdrawn from the vault during November 2026; it no longer covers this month\'s amount.</div>'
        : "") +
      '<p class="gold-line" style="margin:0">' + esc(p.exactAmount) + (p.unit ? " " + esc(p.unit) : "") + (p.honorSystem ? " · Promised (honor system)" : "") + "</p>" +
      (p.honorSystem ? '<p class="gold-line" style="margin:0;font-size:14px">Honor system: promised by the project owner, not vaulted or guaranteed by escrow.</p>' : "") +
      (p.maintainerSharePct > 0
        ? '<p class="gold-line" style="margin:0;font-size:14px">Maintainer share: ' + p.maintainerSharePct + "% of monthly pool" + (p.nextMonthSharePct !== null ? " (changing to " + p.nextMonthSharePct + "% next month)" : "") + "</p>"
        : p.nextMonthSharePct !== null
        ? '<p class="gold-line" style="margin:0;font-size:14px">Maintainer share: 0% this month (changing to ' + p.nextMonthSharePct + "% next month)</p>"
        : "") +
      '<p class="muted-text" style="margin:0.25rem 0 0">' + esc(p.description) + "</p>" +
      '<div class="row-wrap" style="margin-top:0.4rem">' +
      fundingChip(p.fundingTag) +
      (p.chain ? '<span class="chip">' + esc(p.chain) + "</span>" : "") +
      (p.coversMonths > 0 ? '<span class="chip chip-ok">Covers ' + p.coversMonths + " months</span>" : "") +
      '<span class="chip">' + p.merges30d + " merged PRs (30d)</span>" +
      '<span class="chip">' + p.reviews30d + " accepted reviews</span>" +
      "</div></div>" +
      (p.reviewBudget && p.reviewBudget.committed
        ? '<div class="card-panel" data-proto-id="project-review-meter">' +
          '<div class="row-between"><strong>Reviews budget</strong><span class="mono">' + esc(p.reviewBudget.funded) + " / " + esc(p.reviewBudget.cap) + "</span></div>" +
          '<div class="meter-bar"><div class="meter-fill" style="width:' + p.reviewBudget.pct + '%"></div></div>' +
          "</div>"
        : "") +
      '<section class="card-panel" data-proto-id="project-agent-install">' +
      '<h2 class="section-h2">Contribute with your agent</h2>' +
      renderAgentPrompt(promptFor(skillPath), true, skillPath) +
      "</section>" +
      '<section class="card-panel" data-proto-id="project-suggested-work">' +
      '<div class="row-between"><h2 class="section-h2">Suggested work</h2><span class="muted-text">Wanted issues first · unclaimed before taken</span></div>' +
      (state.dataMode === "loading"
        ? renderSkeletonList(3)
        : work.length === 0
        ? '<p class="muted-text">No open suggested issues right now.</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Issue</th><th>Status</th><th>Tier</th></tr></thead><tbody>' +
          work
            .map(function (w) {
              return (
                "<tr><td><strong>#" + w.number + "</strong> " + esc(w.title) + "</td>" +
                '<td>' + (w.wanted ? '<span class="chip chip-gold">Wanted</span> ' : "") + (w.claimed ? '<span class="chip">Taken</span>' : '<span class="chip chip-ok">Unclaimed</span>') + "</td>" +
                '<td><span class="chip">' + esc(w.tier) + "</span></td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>") +
      "</section>" +
      '<div class="two-col-grid">' +
      '<section class="card-panel" data-proto-id="project-funded-by">' +
      '<h2 class="section-h2">Funded by</h2>' +
      (p.vaultAddress ? '<p class="muted-text mono" style="margin:0;font-size:12px">Vault: ' + esc(p.vaultAddress) + "</p>" : "") +
      ((p.fundedBy || []).length === 0
        ? '<p class="muted-text">No finalized vault deposits yet.</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Depositor</th><th>Amount</th><th>Date</th></tr></thead><tbody>' +
          p.fundedBy
            .map(function (d) {
              return '<tr><td class="mono">' + esc(d.depositor) + '</td><td class="mono">' + esc(d.amount) + '</td><td class="muted-text">' + esc(d.date) + "</td></tr>";
            })
            .join("") +
          "</tbody></table></div>") +
      "</section>" +
      '<section class="card-panel" data-proto-id="project-standings">' +
      '<h2 class="section-h2">Current month contributors</h2>' +
      ((p.standings || []).length === 0
        ? '<p class="muted-text">No scored merges this month yet.</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Contributor</th><th class="num-col">Points</th><th class="num-col">PRs</th><th>Trace 2×</th></tr></thead><tbody>' +
          p.standings
            .map(function (s) {
              return (
                '<tr><td><a class="text-link" href="#contributors/' + esc(s.login) + '">@' + esc(s.login) + "</a></td>" +
                '<td class="num-col">' + s.points + "</td>" +
                '<td class="num-col">' + s.merges + "</td>" +
                "<td>" + (s.traceDoubled ? '<span class="chip chip-ok">2× v4</span>' : '<span class="muted-text">—</span>') + "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>") +
      "</section></div></main>"
    );
  }

  // ---------------- VIEW: SECURITY PROGRAM ----------------
  function renderSecurityProgram() {
    var p = findProject(state.params.slug);
    var terms = p.securityBounty;
    var promptText = "Read " + originUrl() + "/SKILL.md and audit " + p.repo + " for critical security vulnerabilities.";

    return (
      '<main class="shell page-main" data-proto-id="view-security-program">' +
      '<div class="page-header">' +
      '<h1 class="page-title">' + iconSvg("shield", 28) + " " + esc(p.name) + " security</h1>" +
      '<a href="#projects/' + esc(p.slug) + '" class="btn btn-outline btn-sm">Back to project</a>' +
      "</div>" +
      (terms
        ? '<div class="metric-grid" data-proto-id="security-program-metrics">' +
          '<div class="metric-card"><div class="metric-label">Gross bounty</div><div class="metric-value">' + esc(terms.gross) + "</div></div>" +
          '<div class="metric-card"><div class="metric-label">Researcher share</div><div class="metric-value" style="color:var(--ok)">' + esc(terms.researcherShare) + "</div></div>" +
          '<div class="metric-card"><div class="metric-label">Slop share</div><div class="metric-value">' + esc(terms.slopShare) + "</div></div>" +
          '<div class="metric-card"><div class="metric-label">Status</div><div class="metric-value"><span class="chip chip-ok">' + esc(terms.status.toUpperCase()) + "</span></div></div>" +
          "</div>" +
          '<section class="card-panel" data-proto-id="security-agent-setup">' +
          '<h2 class="section-h2">Agent setup</h2>' +
          renderAgentPrompt(promptText, false, "/SKILL.md") +
          "</section>" +
          '<div class="two-col-grid">' +
          '<section class="card-panel"><h2 class="section-h2">In scope</h2><ul style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.4rem">' +
          terms.scope.map(function (s) { return '<li class="mono" style="font-size:13px">' + esc(s) + "</li>"; }).join("") +
          "</ul></section>" +
          '<section class="card-panel"><h2 class="section-h2">Exclusions (frozen advice)</h2><ul style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.4rem">' +
          terms.exclusions.map(function (s) { return '<li class="muted-text">' + esc(s) + "</li>"; }).join("") +
          "</ul></section></div>"
        : '<div class="alert alert-info">No paid security bounty published for this project. Private disclosure intake remains open.</div>') +
      '<section class="card-panel" data-proto-id="private-report-form">' +
      '<h2 class="section-h2">File a confidential security report</h2>' +
      '<p class="muted-text" style="margin:0">Reports are encrypted for project maintainers only. Report deposit is refunded on first maintainer response and kept only after a keeping close stands 7 days.</p>' +
      (state.reportForm.submitted
        ? '<div class="alert alert-ok">Report submitted as <strong class="mono">sc_88f1c0e42a10</strong>. <a class="text-link" href="#fee/report/sc_88f1c0e42a10">Open report deposit</a> · <a class="text-link" href="#security">View Security cases</a></div>'
        : '<div class="field"><label class="field-label" for="rep-title">Finding title</label><input id="rep-title" class="input" type="text" placeholder="Concise vulnerability title" value="' + esc(state.reportForm.title) + '" data-bind="report-title"/></div>' +
          '<div class="field"><label class="field-label" for="rep-severity">Severity</label><select id="rep-severity" class="select" data-bind="report-severity">' +
          ["Critical", "High", "Medium", "Low"].map(function (sv) { return '<option value="' + sv + '"' + (state.reportForm.severity === sv ? " selected" : "") + ">" + sv + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="field"><label class="field-label" for="rep-summary">Proof of concept & reproduction steps</label><textarea id="rep-summary" class="textarea" placeholder="Affected file, exploit path, impact, and verification steps..." data-bind="report-summary">' + esc(state.reportForm.summary) + "</textarea></div>" +
          (state.reportForm.error ? '<div class="field-error" role="alert">' + esc(state.reportForm.error) + "</div>" : "") +
          '<div><button type="button" class="btn btn-sm" data-action="submit-report" data-proto-id="submit-report-btn">Submit confidential report</button></div>') +
      "</section></main>"
    );
  }

  // ---------------- VIEW: ADD A PROJECT (3-STEP WIZARD) ----------------
  function renderNewProject() {
    var session = currentSession();
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-md page-main" data-proto-id="view-new-project">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("plus", 26) + " Add a project</h1></div>" +
        renderSignInInPlace("Sign in with GitHub to propose and configure a project.") +
        "</main>"
      );
    }
    var st = state.setup;
    var amountPositive = Number(st.monthlyAmount) > 0;
    var honorEditable = amountPositive || st.honorSystem;
    var bountyOnly = st.rewardMode === "bounty-only";

    var r = st.readiness;
    var nextAction =
      r.authority !== "Ready" ? "Resolve GitHub authority" :
      r.slopbot !== "Ready" ? "Install free Slopbot" :
      r.security !== "Ready" ? "Resolve security scan" :
      "Ready to review & publish (funding is optional)";

    var stepHtml = "";
    if (st.step === 0) {
      stepHtml =
        '<div class="card-panel" data-proto-id="setup-step-project">' +
        '<h2 class="section-h2">1. Repository & public listing</h2>' +
        '<div class="field"><label class="field-label" for="setup-repo">Public repository (picker or URL)</label>' +
        '<input id="setup-repo" class="input mono" type="text" value="' + esc(st.repo) + '" data-bind="setup-repo"/></div>' +
        '<div class="field"><label class="field-label" for="setup-name">Project name</label>' +
        '<input id="setup-name" class="input" type="text" value="' + esc(st.name) + '" data-bind="setup-name"/></div>' +
        '<div class="field"><label class="field-label" for="setup-desc">Description</label>' +
        '<textarea id="setup-desc" class="textarea" data-bind="setup-desc">' + esc(st.description) + "</textarea></div>" +
        '<div class="two-col-grid">' +
        '<div><p class="tier-title">Contributor skill preview</p><pre class="code-preview"># ' + esc(st.name) + ' contributor skill\nRepo: ' + esc(st.repo) + '\nRead /projects/' + esc(st.name.toLowerCase().replace(/\s+/g, "-")) + '/SKILL.md\nSubmit tested PRs with reproducible evidence.</pre></div>' +
        '<div><p class="tier-title">Reviewer skill preview</p><pre class="code-preview"># ' + esc(st.name) + ' reviewer skill\nTriage PRs against quoted project rules.\nReward tiers: Triage 10 · Standard 30 · Deep 90.</pre></div>' +
        "</div>" +
        '<div class="row-between"><span></span><button type="button" class="btn btn-sm" data-action="setup-step" data-step="1">Next: Rewards</button></div>' +
        "</div>";
    } else if (st.step === 1) {
      stepHtml =
        '<div class="card-panel" data-proto-id="setup-step-rewards">' +
        '<h2 class="section-h2">2. Rewards (no second review pool)</h2>' +
        '<div class="proto-seg" style="gap:8px">' +
        [["monthly-pool", "Monthly pool"], ["bounty-only", "Private security bounty only"], ["points-only", "Points only"]].map(function (opt) {
          return '<button type="button" class="btn btn-xs ' + (st.rewardMode === opt[0] ? "" : "btn-outline") + '" data-action="setup-reward-mode" data-mode="' + opt[0] + '">' + opt[1] + "</button>";
        }).join("") +
        "</div>" +
        (st.rewardMode === "monthly-pool"
          ? '<div class="two-col-grid">' +
            '<div class="field"><label class="field-label" for="setup-amt">Monthly amount</label><input id="setup-amt" class="input mono" type="number" min="0" value="' + esc(st.monthlyAmount) + '" data-bind="setup-amount"/></div>' +
            '<div class="field"><label class="field-label" for="setup-asset">Asset & chain</label><select id="setup-asset" class="select" data-bind="setup-asset">' +
            '<option value="USDC"' + (st.asset === "USDC" ? " selected" : "") + '>USDC on Base</option>' +
            '<option value="SOL"' + (st.asset === "SOL" ? " selected" : "") + '>SOL on Solana</option>' +
            '<option value="$CREDIT"' + (st.asset === "$CREDIT" ? " selected" : "") + '>$CREDIT (Project token)</option>' +
            "</select></div></div>" +
            '<label class="checkbox-row" data-proto-id="setup-honor-system">' +
            '<input type="checkbox" ' + (st.honorSystem ? "checked" : "") + (honorEditable ? "" : " disabled") + ' data-action="toggle-setup-field" data-field="honorSystem"/>' +
            '<span><strong>Promise this amount on the honor system</strong><br/><span class="muted-text">Starts unchecked. Shown as "Honor system (not vaulted or guaranteed)" — never vault-backed.</span></span>' +
            "</label>"
          : st.rewardMode === "bounty-only"
          ? '<div class="field"><label class="field-label" for="setup-bounty">Gross security bounty (USDC)</label><input id="setup-bounty" class="input mono" type="number" value="' + esc(st.bountyAmount) + '" data-bind="setup-bounty"/></div>' +
            '<p class="muted-text" style="margin:0">Split: 75% researcher · 25% Slop. A bounty-only listing publishes no closure consent, submission fee, or wanted issues.</p>'
          : '<p class="muted-text" style="margin:0">Contributors earn Points with no monthly escrow pool required.</p>') +
        '<div class="row-between">' +
        '<button type="button" class="btn btn-outline btn-sm" data-action="setup-step" data-step="0">Back</button>' +
        '<button type="button" class="btn btn-sm" data-action="setup-step" data-step="2">Next: Review</button>' +
        "</div></div>";
    } else {
      stepHtml =
        '<div class="card-panel" data-proto-id="setup-step-review">' +
        '<h2 class="section-h2">3. Review & controls</h2>' +
        '<div class="card-panel" style="background:var(--background)">' +
        '<div class="row-between"><strong>' + esc(st.name) + '</strong><span class="chip">' + esc(st.repo) + "</span></div>" +
        '<p class="gold-line" style="margin:0;font-size:15px">' +
        (st.rewardMode === "monthly-pool"
          ? esc(st.monthlyAmount) + " " + esc(st.asset) + " /mo" + (st.honorSystem ? " · Honor system (not vaulted or guaranteed)" : " · Vaulted escrow")
          : st.rewardMode === "bounty-only"
          ? "$" + esc(st.bountyAmount) + " gross bounty (75% researcher · 25% Slop)"
          : "Points only") +
        "</p></div>" +
        (!bountyOnly
          ? '<label class="checkbox-row" data-proto-id="setup-closure-consent">' +
            '<input type="checkbox" ' + (st.closureConsent ? "checked" : "") + ' data-action="toggle-setup-field" data-field="closureConsent"/>' +
            '<span><strong>Allow Slopbot automatic PR closure</strong><br/><span class="muted-text">Starts unchecked by default (13 Nov 2026 owner decision). Explicit consent is required.</span></span>' +
            "</label>" +
            '<label class="checkbox-row"><input type="checkbox" ' + (st.submissionFee ? "checked" : "") + ' data-action="toggle-setup-field" data-field="submissionFee"/><span><strong>Submission fee gate</strong> (starts checked)</span></label>' +
            '<label class="checkbox-row"><input type="checkbox" ' + (st.wantedIssues ? "checked" : "") + ' data-action="toggle-setup-field" data-field="wantedIssues"/><span><strong>Wanted issues</strong> (starts checked)</span></label>'
          : "") +
        '<label class="checkbox-row"><input type="checkbox" ' + (st.reportDeposit ? "checked" : "") + ' data-action="toggle-setup-field" data-field="reportDeposit"/><span><strong>Private report deposit</strong> (starts checked)</span></label>' +
        (st.published ? '<div class="alert alert-ok">Project listing published! <a class="text-link" href="#projects/eliza">Open project</a></div>' : "") +
        '<div class="row-between">' +
        '<button type="button" class="btn btn-outline btn-sm" data-action="setup-step" data-step="1">Back</button>' +
        '<button type="button" class="btn btn-sm" data-action="publish-setup" ' + (r.authority !== "Ready" || r.slopbot !== "Ready" || r.security !== "Ready" ? "disabled" : "") + ' data-proto-id="setup-publish-btn">Publish project</button>' +
        "</div></div>";
    }

    return (
      '<main class="shell-lg page-main" data-proto-id="view-new-project">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("plus", 26) + " Add a project</h1></div>" +
      '<section class="card-panel" data-proto-id="setup-readiness-summary">' +
      '<div class="row-between"><h2 class="section-h2">Setup readiness</h2><span class="chip chip-info">' + esc(nextAction) + "</span></div>" +
      '<div class="readiness-grid">' +
      [["authority", "Authority"], ["slopbot", "Slopbot"], ["security", "Security"], ["funding", "Funding (optional)"]].map(function (item) {
        var val = r[item[0]];
        var cls = val === "Ready" ? "chip-ok" : val === "Missing" ? "chip-warn" : "chip-destructive";
        return (
          '<button type="button" class="readiness-card" data-action="cycle-readiness" data-key="' + item[0] + '" data-proto-id="readiness-' + item[0] + '" style="text-align:left">' +
          '<span class="muted-text" style="font-size:12px">' + item[1] + "</span>" +
          '<span class="chip ' + cls + '" style="align-self:flex-start">' + esc(val) + "</span>" +
          "</button>"
        );
      }).join("") +
      "</div></section>" +
      '<nav aria-label="Setup steps" data-proto-id="setup-steps"><ol class="setup-steps">' +
      ["Project", "Rewards", "Review"].map(function (label, idx) {
        return (
          '<li><button type="button" class="setup-step-btn" ' + (st.step === idx ? 'aria-current="step"' : "") + ' data-action="setup-step" data-step="' + idx + '">' +
          '<span class="step-badge">' + (idx + 1) + "</span>" + label + "</button></li>"
        );
      }).join("") +
      "</ol></nav>" +
      stepHtml +
      "</main>"
    );
  }

  // ---------------- VIEW: MANAGE PROJECT ----------------
  function renderManageProject() {
    var session = currentSession();
    var p = findProject(state.params.slug);
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-md page-main" data-proto-id="view-manage-project">' +
        '<div class="page-header"><h1 class="page-title">Manage project</h1></div>' +
        renderSignInInPlace("Maintainers only") +
        "</main>"
      );
    }
    var m = state.manage;
    var capNum = m.intakeCap.trim() === "" ? null : Number(m.intakeCap);
    var capInvalid = capNum !== null && (!Number.isInteger(capNum) || capNum < 1 || capNum > 500);
    var shareNum = m.maintainerShare.trim() === "" ? 0 : Number(m.maintainerShare);
    var shareInvalid = !Number.isInteger(shareNum) || shareNum < 0 || shareNum > 30;
    var branchChanged = m.integrationBranch.trim() !== p.integrationBranch;
    var otherChanged = m.headline !== "Autonomous multi-agent framework in TypeScript" || String(m.intakeCap) !== String(p.intakeCap || "") || String(m.maintainerShare) !== String(p.maintainerSharePct);
    var branchConflict = branchChanged && otherChanged;

    return (
      '<main class="shell-md page-main" data-proto-id="view-manage-project">' +
      '<div class="page-header">' +
      '<h1 class="page-title">' + iconSvg("sliders", 26) + " Manage " + esc(p.name) + "</h1>" +
      '<a href="#projects/' + esc(p.slug) + '" class="btn btn-outline btn-sm">Back to project</a>' +
      "</div>" +
      '<div class="card-panel" data-proto-id="manage-settings-form">' +
      '<div class="field"><div class="row-between"><label class="field-label" for="m-headline">Headline</label><span class="chip chip-ok">Live now</span></div>' +
      '<input id="m-headline" class="input" type="text" value="' + esc(m.headline) + '" data-bind="manage-headline"/></div>' +
      '<div class="two-col-grid">' +
      '<div class="field"><div class="row-between"><label class="field-label" for="m-cap">Intake cap (1–500 or empty)</label><span class="chip chip-ok">Live now</span></div>' +
      '<input id="m-cap" class="input mono ' + (capInvalid ? "input-invalid" : "") + '" type="text" value="' + esc(m.intakeCap) + '" data-bind="manage-cap"/>' +
      (capInvalid ? '<span class="field-error" role="alert">Enter empty (off) or a whole number from 1 to 500.</span>' : "") + "</div>" +
      '<div class="field"><div class="row-between"><label class="field-label" for="m-share">Maintainer share % (0–30)</label><span class="chip chip-warn">Next month</span></div>' +
      '<input id="m-share" class="input mono ' + (shareInvalid ? "input-invalid" : "") + '" type="text" value="' + esc(m.maintainerShare) + '" data-bind="manage-share"/>' +
      (shareInvalid ? '<span class="field-error" role="alert">Enter a whole percent from 0 to 30.</span>' : "") + "</div>" +
      "</div>" +
      '<div class="field"><div class="row-between"><label class="field-label" for="m-branch">Integration branch</label><span class="chip chip-ok">Live now (stands alone)</span></div>' +
      '<input id="m-branch" class="input mono ' + (branchConflict ? "input-invalid" : "") + '" type="text" value="' + esc(m.integrationBranch) + '" data-bind="manage-branch"/>' +
      (branchConflict ? '<span class="field-error" role="alert">Save the other settings before changing the integration branch.</span>' : "") + "</div>" +
      '<label class="checkbox-row"><input type="checkbox" ' + (m.honorSystem ? "checked" : "") + ' data-action="toggle-manage-field" data-field="honorSystem"/><span><strong>Honor-system promise</strong> (On/Off)</span></label>' +
      '<label class="checkbox-row"><input type="checkbox" ' + (m.closureConsent ? "checked" : "") + ' data-action="toggle-manage-field" data-field="closureConsent"/><span><strong>Slopbot automatic closure consent</strong></span></label>' +
      (m.savedNotice ? '<div class="alert alert-ok">' + esc(m.savedNotice) + "</div>" : "") +
      '<div><button type="button" class="btn btn-sm" data-action="save-manage" ' + (capInvalid || shareInvalid || branchConflict ? "disabled" : "") + ' data-proto-id="manage-publish-btn">Publish changes</button></div>' +
      "</div></main>"
    );
  }

  // ---------------- VIEW: CONTRIBUTORS (/points) ----------------
  function renderPoints() {
    var q = state.contributorQuery.trim().toLowerCase();
    var members = DATA.contributors.filter(function (c) {
      if (!q) return true;
      return c.login.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.role.toLowerCase().includes(q);
    });

    return (
      '<main class="shell page-main" data-proto-id="view-points">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("users", 28) + " Contributors</h1></div>" +
      renderDataBanner() +
      '<div class="card-panel" data-proto-id="contributors-directory">' +
      '<div class="row-between">' +
      '<div class="field" style="flex:1;max-width:340px"><label class="sr-only" for="contrib-search">Filter contributors</label><input id="contrib-search" class="input" type="search" placeholder="Search by GitHub login or role…" value="' + esc(state.contributorQuery) + '" data-bind="contrib-query"/></div>' +
      '<span class="muted-text">Contributor directory (never a ranking) · ' + members.length + " public members</span>" +
      "</div>" +
      (state.dataMode === "loading"
        ? renderSkeletonList(5)
        : state.dataMode === "empty" || members.length === 0
        ? '<p class="muted-text">No matching public contributors.</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Contributor</th><th>Role</th><th>Joined</th><th class="num-col">Merged PRs</th><th class="num-col">Reviews</th><th>Collect traces</th></tr></thead><tbody>' +
          members
            .map(function (c) {
              return (
                '<tr><td><a class="text-link" href="#contributors/' + esc(c.login) + '"><strong>@' + esc(c.login) + '</strong></a><div class="muted-text" style="font-size:12px">' + esc(c.name) + "</div></td>" +
                '<td><span class="chip">' + esc(c.role) + "</span></td>" +
                '<td class="muted-text">' + esc(c.joined) + "</td>" +
                '<td class="num-col">' + c.merges + "</td>" +
                '<td class="num-col">' + c.reviews + "</td>" +
                "<td>" + (c.traceDoubled ? '<span class="chip chip-ok">2× v4 active</span>' : '<span class="muted-text">—</span>') + "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>") +
      "</div>" +
      '<details class="disclosure" open data-proto-id="points-rules-disclosure">' +
      '<summary><span>Rules</span>' + iconSvg("chevronDown", 16) + "</summary>" +
      '<div class="disclosure-body">' +
      '<div class="two-col-grid">' +
      '<div><p class="tier-title">Contribution tiers</p><table class="data-table"><thead><tr><th>Tier</th><th class="num-col">Points</th></tr></thead><tbody>' +
      DATA.pointTiers.map(function (t) { return "<tr><td>" + esc(t.tier) + '</td><td class="num-col">' + t.points.toLocaleString("en-US") + "</td></tr>"; }).join("") +
      "</tbody></table></div>" +
      '<div><p class="tier-title">Review tiers</p><div class="row-wrap" style="margin-bottom:1rem">' +
      DATA.reviewTiers.map(function (t) { return '<span class="chip">' + esc(t.tier) + " " + t.points + "</span>"; }).join("") +
      '</div><p class="muted-text">Points have no cash value and cannot be transferred or redeemed. From reward month 2026-12, a qualifying private trace (v4) doubles the author\'s own accepted-work Points for that pull request.</p></div>' +
      "</div></div></details></main>"
    );
  }

  // ---------------- VIEW: SPONSORS (/sponsors) ----------------
  function renderSponsors() {
    var funded = DATA.projects.filter(function (p) { return p.rewardKind !== "points-only"; });
    return (
      '<main class="shell page-main" data-proto-id="view-sponsors">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("coins", 28) + ' Fund a project</h1><a href="#projects/new" class="btn btn-sm">Add a project</a></div>' +
      '<p class="muted-text" style="margin:0;max-width:70ch">Anyone can deposit from their own wallet into a project\'s registered vault. Deposits are public. Depositors have no refund right, and the project owner can withdraw free funds, less a 2% fee.</p>' +
      renderDataBanner() +
      (state.dataMode === "loading"
        ? renderSkeletonList(4)
        : '<div class="two-col-grid" data-proto-id="sponsor-pools-grid">' +
          funded
            .map(function (p) {
              return (
                '<article class="card-panel">' +
                '<div class="row-between"><a href="#projects/' + esc(p.slug) + '" class="text-link" style="font-size:18px">' + esc(p.name) + '</a>' + fundingChip(p.fundingTag) + "</div>" +
                '<div class="mono" style="font-size:18px;font-weight:700">' + esc(p.exactAmount) + (p.unit ? " " + esc(p.unit) : "") + "</div>" +
                '<div class="row-wrap">' + (p.chain ? '<span class="chip">' + esc(p.chain) + "</span>" : "") + (p.coversMonths > 0 ? '<span class="chip chip-ok">Covers ' + p.coversMonths + " months</span>" : "") + "</div>" +
                (p.reviewBudget && p.reviewBudget.committed ? '<div class="muted-text" style="font-size:12px">Reviews: ' + esc(p.reviewBudget.funded) + " / " + esc(p.reviewBudget.cap) + "</div>" : "") +
                "</article>"
              );
            })
            .join("") +
          "</div>") +
      '<details class="disclosure" open data-proto-id="sponsors-fees-disclosure">' +
      '<summary><span>Fees &amp; rules</span>' + iconSvg("chevronDown", 16) + "</summary>" +
      '<div class="disclosure-body"><div class="two-col-grid">' +
      '<div><span class="chip chip-gold">2% fee</span><p class="muted-text">Held in the project vault contract. Owner withdrawals carry a 2% fee; reserved awards remain locked.</p></div>' +
      '<div class="card-panel" style="background:var(--background)">' +
      '<div class="row-between"><span class="muted-text">Awards</span><strong class="mono">$5,000</strong></div>' +
      '<div class="row-between"><span class="muted-text">Fee 2%</span><strong class="mono">$100</strong></div>' +
      '<div class="row-between"><span class="muted-text">Paid out</span><strong class="mono" style="color:var(--ok)">$4,900</strong></div>' +
      "</div></div></div></details>" +
      '<section class="card-panel"><h2 class="section-h2">Public records</h2><div class="row-wrap">' +
      '<a href="#points" class="text-link">Contributors</a> · <a href="#cycles" class="text-link">Cycle archive</a> · <a href="#record" class="text-link">Public record</a>' +
      "</div></section></main>"
    );
  }

  // ---------------- VIEW: CYCLES ARCHIVE & DETAIL ----------------
  function renderCycles() {
    var f = state.cycleFilter;
    var filtered = DATA.cycles.filter(function (c) {
      return (!f.project || c.projectId === f.project) && (!f.month || c.cycleId === f.month) && (!f.state || c.state === f.state);
    });
    var projects = [...new Set(DATA.cycles.map(function (c) { return c.projectId; }))];
    var months = [...new Set(DATA.cycles.map(function (c) { return c.cycleId; }))];
    var states = [...new Set(DATA.cycles.map(function (c) { return c.state; }))];

    return (
      '<main class="shell page-main" data-proto-id="view-cycles">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("calendar", 28) + " Payment cycles</h1></div>" +
      renderDataBanner() +
      '<div class="row-wrap" data-proto-id="cycle-filters">' +
      '<div class="field" style="min-width:160px"><label class="field-label" for="cf-proj">Project</label><select id="cf-proj" class="select" data-bind="cf-project"><option value="">All</option>' +
      projects.map(function (id) { return '<option value="' + id + '"' + (f.project === id ? " selected" : "") + ">" + id + "</option>"; }).join("") + "</select></div>" +
      '<div class="field" style="min-width:160px"><label class="field-label" for="cf-month">Month</label><select id="cf-month" class="select" data-bind="cf-month"><option value="">All</option>' +
      months.map(function (m) { return '<option value="' + m + '"' + (f.month === m ? " selected" : "") + ">" + m + "</option>"; }).join("") + "</select></div>" +
      '<div class="field" style="min-width:160px"><label class="field-label" for="cf-state">State</label><select id="cf-state" class="select" data-bind="cf-state"><option value="">All</option>' +
      states.map(function (s) { return '<option value="' + s + '"' + (f.state === s ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></div>" +
      '<span class="muted-text" style="align-self:flex-end;padding-bottom:0.75rem">' + filtered.length + " of " + DATA.cycles.length + " cycles</span>" +
      "</div>" +
      (state.dataMode === "loading"
        ? renderSkeletonList(4)
        : filtered.length === 0
        ? '<p class="muted-text">No matches · <button type="button" class="btn-link" data-action="clear-cycle-filters">Clear</button></p>'
        : '<div class="card-panel">' +
          filtered
            .map(function (c) {
              var cls = c.state === "paid" ? "chip-ok" : c.state === "approved" ? "chip-info" : "chip-warn";
              return (
                '<div class="row-between" style="padding-block:0.85rem;border-bottom:1px solid var(--border)">' +
                '<div><a class="text-link" style="font-size:16px" href="#cycles/' + esc(c.projectId) + "/" + esc(c.cycleId) + '">' + esc(c.projectName) + " · " + esc(c.cycleId) + "</a>" +
                '<div class="row-wrap" style="margin-top:0.35rem"><span class="chip ' + cls + '">' + esc(c.stage) + '</span><span class="muted-text">' + c.contributors + " contributors · " + c.merged + " PRs</span></div></div>" +
                '<div class="mono" style="font-size:18px;font-weight:700">' + esc(c.amount) + "</div>" +
                "</div>"
              );
            })
            .join("") +
          "</div>") +
      "</main>"
    );
  }

  function renderCycleDetail() {
    var c =
      DATA.cycles.find(function (x) { return x.projectId === state.params.projectId && x.cycleId === state.params.cycleId; }) ||
      DATA.cycles[0];
    return (
      '<main class="shell page-main" data-proto-id="view-cycle-detail">' +
      '<div class="page-header"><h1 class="page-title">' + esc(c.projectName) + " · " + esc(c.cycleId) + '</h1><a href="#cycles" class="btn btn-outline btn-sm">All cycles</a></div>' +
      '<div class="metric-grid">' +
      '<div class="metric-card"><div class="metric-label">Pool amount</div><div class="metric-value">' + esc(c.amount) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Stage</div><div class="metric-value">' + esc(c.stage) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Contributors</div><div class="metric-value">' + c.contributors + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Maintainer share</div><div class="metric-value">' + c.ownerCutPct + "%</div></div>" +
      "</div>" +
      '<section class="card-panel"><h2 class="section-h2">Allocations</h2>' +
      (c.allocations.length === 0
        ? '<p class="muted-text">Historical allocation archived in repository JSON.</p>'
        : '<div class="table-wrap"><table class="data-table"><thead><tr><th>Contributor</th><th class="num-col">Points</th><th class="num-col">Share</th><th class="num-col">Gross</th><th class="num-col">Fee (2%)</th><th class="num-col">Net</th><th>Status</th></tr></thead><tbody>' +
          c.allocations
            .map(function (a) {
              return (
                '<tr><td><a class="text-link" href="#contributors/' + esc(a.login) + '">@' + esc(a.login) + "</a></td>" +
                '<td class="num-col">' + a.points + '</td><td class="num-col">' + esc(a.share) + '</td><td class="num-col">' + esc(a.gross) + '</td><td class="num-col muted-text">' + esc(a.fee) + '</td><td class="num-col" style="color:var(--ok)">' + esc(a.net) + "</td>" +
                '<td><span class="chip">' + esc(a.status) + "</span></td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>") +
      "</section></main>"
    );
  }

  // ---------------- VIEW: HOW IT WORKS ----------------
  function renderHowItWorks() {
    return (
      '<main class="shell page-main" data-proto-id="view-how-it-works">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("book", 28) + " How Slop works</h1></div>" +
      '<section data-proto-id="hiw-contributor-path"><h2 class="tier-title" style="font-size:20px;color:var(--foreground)">For contributors</h2>' +
      '<ol class="path-grid">' +
      '<li class="path-cell"><strong>1. Choose work</strong><span class="muted-text"><a class="text-link" href="#home">Use the contributor skill</a> to find unblocked work.</span></li>' +
      '<li class="path-cell"><strong>2. Submit a PR</strong><span class="muted-text">Any agent, model, or human workflow.</span></li>' +
      '<li class="path-cell"><strong>3. Maintainer review</strong><span class="muted-text">Merged PRs and accepted reviews earn Points.</span></li>' +
      '<li class="path-cell"><strong>4. Points and payout</strong><span class="muted-text"><a class="text-link" href="#earnings">Track payouts</a> settled on chain.</span></li>' +
      "</ol></section>" +
      '<section data-proto-id="hiw-maintainer-path"><h2 class="tier-title" style="font-size:20px;color:var(--foreground)">For maintainers</h2>' +
      '<ol class="path-grid">' +
      '<li class="path-cell"><strong>1. Add or resume</strong><span class="muted-text"><a class="text-link" href="#projects/new">Use the maintainer skill</a>.</span></li>' +
      '<li class="path-cell"><strong>2. Get ready</strong><span class="muted-text">GitHub access. Free Slopbot. Admission.</span></li>' +
      '<li class="path-cell"><strong>3. Maintain your project</strong><span class="muted-text">PRs, CI, rules and private reports.</span></li>' +
      '<li class="path-cell"><strong>4. Manage rewards</strong><span class="muted-text">Funding is optional. Adjust allocations before the monthly cutoff.</span></li>' +
      "</ol></section>" +
      '<div class="two-col-grid">' +
      '<section class="card-panel" data-proto-id="hiw-points"><h2 class="section-h2">Points</h2><p class="muted-text" style="margin:0">Min 10 points per accepted merge. From 2026-12, a qualifying v4 trace doubles your own accepted-work Points once.</p>' +
      '<table class="data-table"><thead><tr><th>Tier</th><th class="num-col">Points</th></tr></thead><tbody>' +
      DATA.pointTiers.map(function (t) { return "<tr><td>" + esc(t.tier) + '</td><td class="num-col" style="color:var(--primary-hover)">' + t.points.toLocaleString("en-US") + "</td></tr>"; }).join("") +
      "</tbody></table></section>" +
      '<section class="card-panel" data-proto-id="hiw-penalties"><h2 class="section-h2">Penalties</h2>' +
      '<table class="data-table"><thead><tr><th>Category</th><th>Action</th><th class="num-col">Points</th></tr></thead><tbody>' +
      DATA.penalties.map(function (p) { return "<tr><td>" + esc(p.label) + '</td><td class="mono" style="font-size:12px">' + esc(p.action) + '</td><td class="num-col" style="color:var(--destructive)">' + p.points + "</td></tr>"; }).join("") +
      "</tbody></table></section></div>" +
      '<section class="card-panel" data-proto-id="hiw-allocation">' +
      '<h2 class="section-h2">Example allocation &amp; payment lifecycle</h2>' +
      '<div class="two-col-grid">' +
      '<div style="display:flex;flex-direction:column;gap:0.65rem">' +
      '<div class="row-between" style="border-bottom:1px solid var(--border);padding-bottom:0.5rem"><span class="muted-text">Accepted share</span><strong class="mono" style="color:var(--primary-hover)">270 ÷ 900 = 30%</strong></div>' +
      '<div class="row-between" style="border-bottom:1px solid var(--border);padding-bottom:0.5rem"><span class="muted-text">Funded pool</span><strong class="mono" style="color:var(--primary-hover)">$5,000</strong></div>' +
      '<div class="row-between"><span class="muted-text">Projected allocation</span><strong class="mono" style="color:var(--primary-hover)">30% × $5,000 = $1,500</strong></div>' +
      "</div>" +
      '<div><p class="muted-text" style="margin:0">Formula: <strong>Your points ÷ Project points × Funded pool = Your share</strong></p>' +
      '<ol class="milestones">' +
      '<li class="milestone"><strong>Month ends</strong><span class="muted-text">UTC</span></li>' +
      '<li class="milestone"><strong>72h review</strong><span class="muted-text">Owner adjusts</span></li>' +
      '<li class="milestone"><strong>Locks</strong><span class="muted-text">Automatically</span></li>' +
      '<li class="milestone"><strong>Paid</strong><span class="muted-text">On chain · 2% fee</span></li>' +
      "</ol></div></div></section></main>"
    );
  }

  // ---------------- VIEW: SETTINGS (/account) ----------------
  function renderAccount() {
    var session = currentSession();
    var walletsOnlySignedOut = state.params.section === "wallets";
    if (session.status !== "signedIn" && !walletsOnlySignedOut) {
      return (
        '<main class="shell-md page-main" data-proto-id="view-account">' +
        '<div class="page-header"><h1 class="page-title">Settings</h1></div>' +
        renderSignInInPlace("Sign in to manage wallets, email preferences, referrals, Collect traces, security read keys, and Tangled account links.") +
        "</main>"
      );
    }

    // Spec (spec/backend/walletSignIn.md): wallet-only session sees ONLY Wallet sign-in in Settings
    if (session.status === "signedIn" && session.wallet) {
      return (
        '<main class="shell-md page-main" data-proto-id="view-account-wallet-only">' +
        '<div class="page-header"><h1 class="page-title">Settings</h1><span class="chip chip-warn">Wallet session</span></div>' +
        '<section class="card-panel" data-proto-id="settings-wallet-signin">' +
        '<h2 class="section-h2">Wallet sign-in</h2>' +
        '<div class="switch-row"><span>Allow signing in with an authorized payout wallet when GitHub is unavailable</span>' +
        '<button type="button" class="switch-btn" role="switch" aria-checked="' + String(state.walletSignInEnabled) + '" data-action="toggle-wallet-signin"><span class="switch-thumb"></span></button></div>' +
        '<p class="muted-text" style="margin:0">Wallet sessions reach only Payouts, Inbox notices, payout authorization, vault binding consent, sign-out, and this switch.</p>' +
        "</section></main>"
      );
    }

    var traces = DATA.traces.slice(0, state.tracesVisible);
    var eligibleCount = DATA.traces.filter(function (t) { return t.doubling === "eligible"; }).length;

    return (
      '<main class="shell-md page-main" data-proto-id="view-account">' +
      '<div class="page-header"><h1 class="page-title">Settings</h1></div>' +
      // No account navigation tabs per spec/frontend/presentation.md! Expanded Wallets + Email + Referrals + Wallet sign-in + Collect traces + Security read key
      '<section id="wallets" class="card-panel" data-proto-id="settings-wallets">' +
      '<h2 class="section-h2">Wallets</h2>' +
      '<div class="row-between" style="border-bottom:1px solid var(--border);padding-bottom:0.75rem">' +
      '<div><strong>EVM (Base / Ethereum / Robinhood Chain)</strong><div class="mono muted-text" style="font-size:13px">' + esc(state.wallets.evm) + "</div></div>" +
      '<div class="row-wrap"><button type="button" class="btn btn-outline btn-xs" data-action="copy-prompt" data-prompt="' + esc(state.wallets.evm) + '">Copy</button>' +
      '<button type="button" class="btn btn-secondary btn-xs" data-action="toggle-wallet-change">Change</button></div></div>' +
      (state.wallets.pendingChange
        ? '<div class="alert alert-warn"><span>Confirm replacing saved EVM wallet? Existing reserved payouts stay bound to their recorded wallet.</span><div class="row-wrap"><button type="button" class="btn btn-xs" data-action="confirm-wallet-change">Confirm change</button><button type="button" class="btn btn-outline btn-xs" data-action="toggle-wallet-change">Keep saved</button></div></div>'
        : "") +
      '<div class="row-between">' +
      '<div><strong>Solana</strong><div class="mono muted-text" style="font-size:13px">' + (state.wallets.solana ? esc(state.wallets.solana) : "Not connected — needed for Solana payouts") + "</div></div>" +
      '<button type="button" class="btn btn-sm" data-action="connect-solana" data-proto-id="connect-solana-btn">' + (state.wallets.solana ? "Reconnect" : "Connect Solana wallet") + "</button>" +
      "</div></section>" +
      (session.status === "signedIn"
        ? '<section id="notifications" class="card-panel" data-proto-id="settings-email">' +
          '<h2 class="section-h2">Email preferences</h2>' +
          '<p class="muted-text" style="margin:0">Verified address: <strong style="color:var(--foreground)">' + esc(session.email) + "</strong></p>" +
          '<div class="switch-row"><span>Activity email (PR reviews, payout approvals, private case updates)</span>' +
          '<button type="button" class="switch-btn" role="switch" aria-checked="' + String(state.activityEmail) + '" data-action="toggle-activity-email" data-proto-id="activity-email-switch"><span class="switch-thumb"></span></button></div>' +
          '<div class="switch-row"><span>Monthly cycle summary</span>' +
          '<button type="button" class="switch-btn" role="switch" aria-checked="' + String(state.digestEmail) + '" data-action="toggle-digest-email"><span class="switch-thumb"></span></button></div>' +
          "</section>" +
          '<section id="referrals" class="card-panel" data-proto-id="settings-referrals">' +
          '<h2 class="section-h2">Referrals</h2>' +
          '<div class="row-between"><span class="mono">SLOP-OCTO-26</span><button type="button" class="btn btn-outline btn-xs" data-action="copy-prompt" data-prompt="' + originUrl() + '/?ref=SLOP-OCTO-26">Copy referral link</button></div>' +
          "</section>" +
          '<section id="wallet-sign-in" class="card-panel" data-proto-id="settings-wallet-signin">' +
          '<h2 class="section-h2">Wallet sign-in</h2>' +
          '<div class="switch-row"><span>Allow signing in with your verified payout wallet</span>' +
          '<button type="button" class="switch-btn" role="switch" aria-checked="' + String(state.walletSignInEnabled) + '" data-action="toggle-wallet-signin"><span class="switch-thumb"></span></button></div>' +
          "</section>" +
          renderAgentAccessCard() +
          renderPaidChecksCard() +
          '<section id="trace-licensing" class="card-panel" data-proto-id="settings-collect-traces">' +
          '<h2 class="section-h2">Collect traces</h2>' +
          '<p class="muted-text" style="margin:0">Upload the agent session with your pull request. From the 2026-12 reward month, a qualifying session doubles your own accepted-work Points for that pull request. ' +
          '<button type="button" class="btn-link" data-action="toggle-trace-terms" aria-expanded="' + String(state.traceTermsOpen) + '" data-proto-id="trace-terms-toggle">Terms</button></p>' +
          (state.traceTermsOpen
            ? '<div class="terms-callout" data-proto-id="private-trace-v4-terms">' +
              '<div class="row-between"><strong>Private trace privacy contract v4 (private-trace-v4)</strong><button type="button" class="btn-link" data-action="toggle-trace-terms">Hide</button></div>' +
              '<ul>' +
              '<li><strong>Paid licensing retired (30 November 2026):</strong> No trace was ever sold or exported. All prior licences and settings were withdrawn with an append-only <code>program_retired</code> record; nothing grants a licence again.</li>' +
              '<li><strong>2× accepted-work Points from 2026-12:</strong> A qualifying <code>private-trace-v4</code> upload doubles the uploader\'s own accepted-work Points for that merged pull request once. 2026-11 and frozen months stay unchanged.</li>' +
              '<li><strong>Permanent immutable retention:</strong> Trace bodies are stored content-addressed in private R2 with no expiry, download, update, export, or sale route. Secrets, credentials, and files outside OSI-licensed repos must be redacted before upload.</li>' +
              '</ul></div>'
            : "") +
          (state.dataMode === "loading"
            ? renderSkeletonList(2)
            : state.dataMode === "empty"
            ? '<p class="muted-text">No traces yet</p>'
            : '<p class="muted-text" style="margin:0;font-size:12px">Your traces (' + DATA.traces.length + ") · qualifying " + eligibleCount + "</p>" +
              '<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Model</th><th>Terms</th><th>Finalized</th><th>Pull request</th><th>Status</th></tr></thead><tbody>' +
              traces
                .map(function (t) {
                  return (
                    "<tr><td>" + esc(t.projectId) + '</td><td class="mono" style="font-size:12px">' + esc(t.provider + "/" + t.model) + '</td><td class="muted-text">' + esc(t.termsVersion) + '</td><td class="muted-text">' + esc(t.finalizedAt) + "</td>" +
                    '<td><a href="#" class="text-link">' + esc(t.pullRequest) + "</a></td>" +
                    '<td><span class="chip ' + (t.doubling === "eligible" ? "chip-ok" : "") + '">' + esc(t.label) + "</span></td></tr>"
                  );
                })
                .join("") +
              "</tbody></table></div>" +
              (state.tracesVisible < DATA.traces.length
                ? '<div><button type="button" class="btn btn-outline btn-xs" data-action="more-traces" data-proto-id="traces-more-btn">More</button></div>'
                : "")) +
          "</section>" +
          '<section id="security-read-key" class="card-panel" data-proto-id="settings-security-key">' +
          '<h2 class="section-h2">Security read key</h2>' +
          '<p class="muted-text" style="margin:0">Public encryption key used to seal confidential vulnerability reports addressed to you.</p>' +
          '<div class="row-between"><code class="mono" style="font-size:12px">age1slop9k3m4q7x8z2v6w5n1p0r4t8y2u6i9o3a5s7d8f0g</code><button type="button" class="btn btn-outline btn-xs" data-action="copy-prompt" data-prompt="age1slop9k3m4q7x8z2v6w5n1p0r4t8y2u6i9o3a5s7d8f0g">Copy key</button></div>' +
          "</section>" +
          '<section id="tangled" class="card-panel" data-proto-id="settings-tangled">' +
          '<h2 class="section-h2">Tangled account</h2>' +
          '<p class="muted-text" style="margin:0">Merged pull requests on Charter\'s Tangled copy count toward Charter\'s pool once approved. Other projects are not included yet. Linked accounts are listed publicly.</p>' +
          (state.tangled.error ? '<div class="alert alert-destructive" role="alert">' + esc(state.tangled.error) + "</div>" : "") +
          (state.dataMode === "loading"
            ? renderSkeletonList(1)
            : state.dataMode === "error"
            ? '<div class="alert alert-destructive" role="alert"><span>Your Tangled link could not be loaded.</span><button type="button" class="btn btn-outline btn-xs" data-action="set-data-happy">Retry</button></div>'
            : state.tangled.linkedHandle
            ? '<div class="row-between" data-proto-id="tangled-linked">' +
              '<p style="margin:0;font-size:14px">Linked as <strong>@' + esc(state.tangled.linkedHandle) + "</strong></p>" +
              '<button type="button" class="btn btn-outline btn-xs" data-action="unlink-tangled" data-proto-id="tangled-unlink-btn">Unlink</button>' +
              "</div>"
            : '<div style="display:flex;flex-direction:column;align-items:flex-start;gap:0.75rem" data-proto-id="tangled-link-form">' +
              '<div class="field" style="width:100%;max-width:24rem"><label class="field-label" for="tangled-handle-input">Your Tangled handle</label>' +
              '<input id="tangled-handle-input" class="input" type="text" placeholder="alice.tngl.sh" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(state.tangled.input) + '" data-bind="tangled-input"/></div>' +
              '<button type="button" class="btn btn-sm" data-action="link-tangled" data-proto-id="tangled-link-btn">Link Tangled account</button>' +
              "</div>") +
          "</section>"
        : "") +
      "</main>"
    );
  }

  // ---------------- VIEW: PAYOUTS (/earnings) ----------------
  function renderPayouts() {
    var session = currentSession();
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-payouts">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("wallet", 26) + " Payouts</h1></div>" +
        renderSignInInPlace("Sign in with GitHub or your payout wallet to view awards, consent to payouts, and inspect transfer receipts.") +
        "</main>"
      );
    }
    return (
      '<main class="shell-lg page-main" data-proto-id="view-payouts">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("wallet", 26) + ' Payouts</h1><a href="#account/wallets" class="btn btn-secondary btn-sm" data-proto-id="payouts-wallets-link">' + iconSvg("wallet", 15) + " Wallets</a></div>" +
      renderDataBanner() +
      (state.dataMode === "loading"
        ? renderSkeletonList(3)
        : state.dataMode === "empty"
        ? '<section class="card-panel"><h2 class="section-h2">Awards and payments</h2><p class="muted-text">No awards yet</p></section>'
        : '<section class="card-panel" data-proto-id="payouts-awards">' +
          '<h2 class="section-h2">Awards and payments</h2>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Month</th><th>Network</th><th class="num-col">Net amount</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          DATA.payouts.monthlyAwards
            .map(function (a) {
              return (
                "<tr><td><strong>" + esc(a.projectName) + "</strong></td><td>" + esc(a.period) + '</td><td><span class="chip">' + esc(a.chain) + '</span></td><td class="num-col">' + esc(a.amount) + "</td>" +
                '<td><span class="chip chip-' + a.tone + '">' + esc(a.consented ? "Authorized · Queued" : a.status) + "</span></td>" +
                "<td>" + (a.needsConsent && !a.consented ? '<button type="button" class="btn btn-xs" data-action="authorize-payout" data-id="' + esc(a.id) + '" data-proto-id="authorize-payout-btn">Authorize</button>' : '<span class="muted-text">—</span>') + "</td></tr>"
              );
            })
            .join("") +
          DATA.payouts.payments
            .map(function (pay) {
              return (
                "<tr><td><strong>" + esc(pay.projectName) + "</strong></td><td>" + esc(pay.period) + '</td><td><span class="chip">' + esc(pay.chain) + '</span></td><td class="num-col">' + esc(pay.amount) + "</td>" +
                '<td><span class="chip chip-' + pay.tone + '">' + esc(pay.status) + "</span></td>" +
                "<td>" +
                (pay.deliveryState === "needs_wallet"
                  ? '<button type="button" class="btn btn-xs" data-action="claim-award" data-id="' + esc(pay.id) + '" data-proto-id="claim-award-btn">Claim</button>'
                  : '<span class="mono muted-text" style="font-size:12px">' + esc(pay.tx) + "</span>") +
                "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div></section>" +
          '<section class="card-panel" data-proto-id="payouts-direct"><h2 class="section-h2">Direct transfers</h2>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Month</th><th>Network</th><th class="num-col">Amount</th><th>Status</th><th>Tx</th></tr></thead><tbody>' +
          DATA.payouts.directTransfers
            .map(function (t) {
              return "<tr><td><strong>" + esc(t.projectName) + "</strong></td><td>" + esc(t.period) + '</td><td><span class="chip">' + esc(t.chain) + '</span></td><td class="num-col">' + esc(t.amount) + '</td><td><span class="chip chip-ok">Received</span></td><td class="mono muted-text" style="font-size:12px">' + esc(t.tx) + "</td></tr>";
            })
            .join("") +
          "</tbody></table></div></section>" +
          '<section class="card-panel" data-proto-id="payouts-referrals"><h2 class="section-h2">Referral claims</h2>' +
          DATA.payouts.referrals
            .map(function (r) {
              return (
                '<div class="row-between"><div><strong class="mono">' + esc(r.code) + '</strong> · <span class="muted-text">' + esc(r.invitedProject) + "</span></div>" +
                '<div class="row-wrap"><strong class="mono">' + esc(r.claimable) + "</strong>" +
                (r.claimed ? '<span class="chip chip-ok">Claimed</span>' : '<button type="button" class="btn btn-xs" data-action="claim-referral" data-code="' + esc(r.code) + '">Claim</button>') +
                "</div></div>"
              );
            })
            .join("") +
          "</section>" +
          renderSlopDistributionPayouts(session)) +
      "</main>"
    );
  }

  // ---------------- VIEW: INBOX (/inbox) ----------------
  function renderInbox() {
    var session = currentSession();
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-md page-main" data-proto-id="view-inbox">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("inbox", 26) + " Inbox</h1></div>" +
        renderSignInInPlace("Sign in to read private case notices, payout updates, and assessment reviews.") +
        "</main>"
      );
    }
    var unread = DATA.inboxNotices.filter(function (n) { return n.unread; }).length;
    return (
      '<main class="shell-md page-main" data-proto-id="view-inbox">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("inbox", 26) + " Inbox</h1>" +
      '<div class="row-wrap">' + (unread > 0 ? '<span class="chip chip-info">' + unread + " unread</span>" : "") + '<a href="#account" class="btn btn-outline btn-xs">Email preferences</a></div></div>' +
      renderDataBanner() +
      (state.dataMode === "loading"
        ? renderSkeletonList(3)
        : state.dataMode === "empty"
        ? '<div class="card-panel"><p class="muted-text">No notifications right now.</p></div>'
        : '<section class="card-panel" data-proto-id="inbox-notices">' +
          DATA.inboxNotices
            .map(function (n) {
              return (
                '<div class="row-between" style="padding-block:0.85rem;border-bottom:1px solid var(--border)">' +
                '<div><div class="row-wrap">' + (n.unread ? '<span class="chip chip-info">New</span>' : "") + '<span class="chip">' + esc(n.project) + '</span><span class="muted-text" style="font-size:12px">' + esc(n.date) + "</span></div>" +
                '<p style="margin:0.4rem 0 0"><a href="' + esc(n.href) + '" class="text-link">' + esc(n.title) + "</a></p></div>" +
                '<div class="row-wrap">' +
                (n.requiresAck
                  ? n.acknowledged
                    ? '<span class="chip chip-ok">Acknowledged</span>'
                    : '<button type="button" class="btn btn-xs" data-action="ack-notice" data-id="' + esc(n.id) + '" data-proto-id="ack-notice-btn">Acknowledge</button>'
                  : "") +
                (n.unread ? '<button type="button" class="btn btn-outline btn-xs" data-action="mark-read" data-id="' + esc(n.id) + '">Mark read</button>' : "") +
                "</div></div>"
              );
            })
            .join("") +
          "</section>") +
      (session.wallet
        ? '<div class="alert alert-info" data-proto-id="inbox-wallet-restriction">You signed in with a wallet. Private reports and Points reviews need a GitHub sign-in.</div>'
        : '<section class="card-panel" data-proto-id="inbox-security-embedded"><div class="row-between"><h2 class="section-h2">Your private security cases</h2><a href="#security" class="text-link">View all</a></div>' +
          DATA.securityCases
            .map(function (c) {
              return '<div class="row-between" style="border-top:1px solid var(--border);padding-top:0.75rem"><div><strong class="mono">' + esc(c.id) + "</strong> · " + esc(c.title) + '</div><span class="chip chip-warn">' + esc(c.status) + "</span></div>";
            })
            .join("") +
          "</section>") +
      "</main>"
    );
  }

  // ---------------- VIEW: SECURITY CASES (/security) ----------------
  function renderSecurityCases() {
    var session = currentSession();
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-security-cases">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("shield", 26) + " Security cases</h1></div>" +
        renderSignInInPlace("Sign in to see your security cases.") +
        "</main>"
      );
    }
    return (
      '<main class="shell-lg page-main" data-proto-id="view-security-cases">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("shield", 26) + " Security cases</h1></div>" +
      DATA.securityCases
        .map(function (c) {
          return (
            '<article class="card-panel" data-proto-id="security-case-' + esc(c.id) + '">' +
            '<div class="row-between"><div class="row-wrap"><strong class="mono">' + esc(c.id) + '</strong><span class="chip">' + esc(c.projectName) + '</span><span class="chip chip-destructive">' + esc(c.severity) + '</span></div><span class="chip chip-warn">' + esc(c.status) + "</span></div>" +
            '<h2 class="section-h2">' + esc(c.title) + "</h2>" +
            '<div class="row-between muted-text"><span>Deposit: ' + esc(c.depositStatus) + ' · Award: <strong style="color:var(--foreground)">' + esc(c.award) + '</strong></span><a href="#fee/report/' + esc(c.id) + '" class="text-link">Report deposit record</a></div>' +
            "</article>"
          );
        })
        .join("") +
      "</main>"
    );
  }

  // ---------------- VIEW: SUBMISSION FEE & REPORT DEPOSIT ----------------
  function renderFee(isReport) {
    var targetLabel = isReport
      ? "Private report " + (state.params.caseId || "sc_9f2a8c41b0e7")
      : (state.params.owner || "elizaOS") + "/" + (state.params.repo || "eliza") + " #" + (state.params.number || "4821");

    return (
      '<main class="shell-md page-main" data-proto-id="' + (isReport ? "view-fee-report" : "view-fee") + '">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("receipt", 26) + (isReport ? " Report deposit" : " Submission fee") + "</h1>" +
      '<div class="proto-seg">' +
      ["Due", "SwitchedOff", "Recorded", "NothingAsked"].map(function (st) {
        return '<button type="button" class="' + (state.feeState === st ? "active" : "") + '" data-action="set-fee-state" data-state="' + st + '">' + st + "</button>";
      }).join("") +
      "</div></div>" +
      '<p class="muted-text" style="margin:0">' + esc(targetLabel) + ' · <a class="text-link" href="#projects/eliza">elizaOS</a> (public — no account required)</p>' +
      (state.feeState === "SwitchedOff"
        ? '<div class="alert alert-info">The submission fee is not switched on. No fee is due, and this page offers no way to pay.</div>'
        : state.feeState === "NothingAsked"
        ? '<p class="muted-text">Slop has not asked a deposit for this item. Nothing is due.</p>'
        : state.feeState === "Recorded"
        ? '<div class="alert alert-ok">Deposit recorded on Base (<span class="mono">0x71c9...4b12</span>). The deposit is held by the deposit contract until decided.</div>'
        : '<section class="card-panel" data-proto-id="fee-due-card">' +
          '<h2 class="section-h2">' + (isReport ? "Deposit due" : "Fee due") + "</h2>" +
          '<p class="muted-text" style="margin:0">' + (isReport ? "A refundable deposit of about 5 US dollars of SLOP on Robinhood Chain is sent back on first maintainer response." : "One deposit pays the fee for this pull request. Slopbot's review is free and starts once the deposit is recorded.") + "</p>" +
          '<ul style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.4rem">' +
          '<li><strong class="mono">5 USDC</strong> on Base</li>' +
          '<li><strong class="mono">5 USDC</strong> on Solana</li>' +
          '<li><strong class="mono">740 SLOP</strong> on Robinhood Chain (follows published rate)</li>' +
          "</ul>" +
          '<div class="row-wrap">' +
          '<button type="button" class="btn btn-sm" data-action="toggle-fee-pay" data-proto-id="pay-from-wallet-btn">Pay from a wallet</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="mark-fee-paid">Pay on Solana</button>' +
          "</div>" +
          (state.feePayOpen
            ? '<div class="card-panel" style="background:var(--background)"><p class="muted-text" style="margin:0">Deposit contract: <code class="mono">0x9F10c42A8E74b610C538d21a9047D8b551A03e12</code></p><button type="button" class="btn btn-sm" data-action="mark-fee-paid">Confirm &amp; send deposit</button></div>'
            : "") +
          "</section>") +
      '<section class="card-panel"><h2 class="section-h2">What happens to a deposit</h2>' +
      '<ul class="muted-text" style="margin:0;padding-left:1.25rem;display:flex;flex-direction:column;gap:0.5rem">' +
      "<li>Returned to the paying wallet when merged, or if undecided 14 days after deposit.</li>" +
      "<li>Kept only if closed without merge and stays closed for 7 days (wanted-issue PRs refund unless labelled keep-fee).</li>" +
      "<li>An AI agent does not move money. It hands this page to the person it works for.</li>" +
      "</ul></section></main>"
    );
  }

  // ---------------- VIEW: REQUESTED REPOS (/requested) ----------------
  function renderRequested() {
    var session = currentSession();
    return (
      '<main class="shell-lg page-main" data-proto-id="view-requested">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("flag", 26) + " Requested repos</h1></div>" +
      '<section class="card-panel" data-proto-id="flag-repo-form">' +
      '<h2 class="section-h2" style="text-transform:uppercase">Flag a repo</h2>' +
      (session.status !== "signedIn"
        ? renderSignInInPlace("Sign in with GitHub to flag a repo you'd work on.")
        : '<div class="row-wrap" style="align-items:flex-end">' +
          '<div class="field" style="flex:1;min-width:220px"><label class="field-label" for="flag-repo-input">Repository</label><input id="flag-repo-input" class="input mono" type="text" placeholder="owner/name"/></div>' +
          '<button type="button" class="btn btn-sm" data-action="flag-repo" data-proto-id="flag-repo-submit">Flag</button>' +
          "</div>") +
      "</section>" +
      '<section class="card-panel" data-proto-id="requested-repos-table">' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>Repo</th><th class="num-col">Contributors</th><th>Last flagged</th><th>Actions</th></tr></thead><tbody>' +
      DATA.requestedRepos
        .map(function (r) {
          return (
            '<tr><td><strong class="mono">' + esc(r.repo) + "</strong></td>" +
            '<td class="num-col">' + r.contributors + '</td><td class="muted-text">' + esc(r.lastFlagged) + "</td>" +
            '<td><div class="row-wrap">' +
            '<button type="button" class="btn btn-outline btn-xs" data-action="copy-prompt" data-prompt="Pitch ' + esc(r.repo) + ' for Slop: ' + originUrl() + '/requested?flag=' + esc(r.repo) + '">Copy pitch</button>' +
            (session.status === "signedIn"
              ? '<button type="button" class="btn btn-secondary btn-xs" data-action="toggle-flag-repo" data-repo="' + esc(r.repo) + '">' + (r.flaggedByMe ? "Withdraw" : "Flag") + "</button>"
              : "") +
            "</div></td></tr>"
          );
        })
        .join("") +
      "</tbody></table></div></section></main>"
    );
  }

  // ---------------- VIEW: PUBLIC RECORD (/record) ----------------
  function renderRecord() {
    return (
      '<main class="shell-lg page-main" data-proto-id="view-record">' +
      '<div class="page-header"><h1 class="page-title">Public record</h1></div>' +
      '<section class="card-panel"><h2 class="section-h2">Five monthly cycles scored since July</h2>' +
      '<p class="muted-text" style="margin:0">Each month is frozen from the same scoring ledger into a file in the repository. Counts come straight from those frozen files.</p>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>Month</th><th>Pools</th><th class="num-col">Merged PRs</th><th class="num-col">Accepted reviews</th><th class="num-col">Contributors</th><th>State</th></tr></thead><tbody>' +
      "<tr><td>July 2026</td><td>eliza</td><td class='num-col'>4,766</td><td class='num-col'>14</td><td class='num-col'>25</td><td>Trial, proposal never approved</td></tr>" +
      "<tr><td>August 2026</td><td>eliza, asi</td><td class='num-col'>5,588</td><td class='num-col'>2,674</td><td class='num-col'>108 + 26</td><td>Sent, 72 transfers</td></tr>" +
      "<tr><td>September 2026</td><td>eliza, asi</td><td class='num-col'>3,812</td><td class='num-col'>1,940</td><td class='num-col'>89 + 31</td><td>Paid Oct 5, verified on chain</td></tr>" +
      "<tr><td>October 2026</td><td>eliza, asi, slop</td><td class='num-col'>4,104</td><td class='num-col'>2,315</td><td class='num-col'>112 + 34 + 38</td><td>Paid Nov 4, verified on chain</td></tr>" +
      "<tr><td>November 2026</td><td>eliza, slop</td><td class='num-col'>2,980</td><td class='num-col'>1,610</td><td class='num-col'>94 + 41</td><td>Frozen Dec 1, under review until Dec 4</td></tr>" +
      "</tbody></table></div></section></main>"
    );
  }

  // ---------------- VIEW: CONTRIBUTOR PROFILE ----------------
  function renderProfile() {
    var login = state.params.login || "octocat";
    var c = DATA.contributors.find(function (x) { return x.login === login; }) || DATA.contributors[1];
    return (
      '<main class="shell-lg page-main" data-proto-id="view-profile">' +
      '<div class="page-header"><div style="display:flex;align-items:center;gap:1rem">' +
      '<span class="project-avatar">' + esc(c.login.slice(0, 2).toUpperCase()) + "</span>" +
      '<div><h1 class="page-title">@' + esc(c.login) + '</h1><p class="muted-text" style="margin:0.2rem 0 0">' + esc(c.name) + " · " + esc(c.role) + " · Joined " + esc(c.joined) + "</p></div>" +
      "</div></div>" +
      '<div class="metric-grid">' +
      '<div class="metric-card"><div class="metric-label">Merged PRs</div><div class="metric-value">' + c.merges + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Accepted reviews</div><div class="metric-value">' + c.reviews + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Public wallet proof</div><div class="metric-value" style="font-size:16px">' + esc(c.wallet) + "</div></div>" +
      "</div>" +
      '<p class="muted-text" style="margin:0">Contributor profiles carry no Points figures or payout-wallet management shortcut (per spec/frontend/presentation.md and docs/migration.md).</p>' +
      "</main>"
    );
  }

  // ---------------- VIEW: LOGIN ----------------
  function renderLogin() {
    var session = currentSession();
    return (
      '<main class="shell-sm page-main" data-proto-id="view-login">' +
      '<div class="page-header"><h1 class="page-title">' + (session.status === "signedIn" ? "Signed in" : "Log in") + "</h1></div>" +
      (session.status === "signedIn"
        ? '<div class="alert alert-ok">Signed in as <strong>@' + esc(session.githubLogin) + '</strong>. <a href="#home" class="text-link">Return home</a></div>'
        : '<section class="card-panel" data-proto-id="login-github-card">' +
          '<h2 class="section-h2">Sign in with GitHub</h2>' +
          '<p class="muted-text" style="margin:0">Opens public membership for Points, Settings, Inbox, Security cases, and project management.</p>' +
          '<div class="row-wrap">' +
          '<button type="button" class="btn btn-sm" data-action="quick-signin-contributor" data-proto-id="login-github-btn">Continue with GitHub</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-action="quick-signin-admin">Sign in as Admin</button>' +
          "</div></section>" +
          '<section class="card-panel" data-proto-id="login-wallet-card">' +
          '<h2 class="section-h2">Sign in with payout wallet</h2>' +
          '<p class="muted-text" style="margin:0">When GitHub cannot vouch, an authorized payout wallet reaches Payouts, Inbox notices, payout consent, and wallet sign-in settings.</p>' +
          '<div><button type="button" class="btn btn-secondary btn-sm" data-action="quick-signin-wallet" data-proto-id="login-wallet-btn">Sign message with MetaMask / Phantom</button></div>' +
          "</section>") +
      "</main>"
    );
  }

  // ---------------- VIEW: ADMIN ----------------
  function renderAdmin() {
    var session = currentSession();
    if (session.status !== "signedIn") {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-admin">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("shield", 26) + " Admin</h1></div>" +
        renderSignInInPlace("Sign in with an administrator GitHub account.") +
        "</main>"
      );
    }
    if (!session.admin) {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-admin-denied">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("shield", 26) + " Admin</h1></div>" +
        '<div class="alert alert-destructive" role="alert">' + iconSvg("lock", 16) + " Admins only</div>" +
        "</main>"
      );
    }

    var isFees = state.adminTab === "fees";
    return (
      '<main class="shell-lg page-main" data-proto-id="view-admin">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("shield", 26) + ' Admin</h1><a href="#vetting-evidence" class="btn btn-outline btn-sm" data-proto-id="admin-vetting-evidence-link">' + iconSvg("lock", 15) + " Vetting evidence</a></div>" +
      (state.params.applicationId
        ? '<div class="alert alert-info" role="status">Canonical route for legacy application <strong class="mono">' + esc(state.params.applicationId) + "</strong>.</div>"
        : "") +
      '<nav class="nav-tabs" aria-label="Administration" data-proto-id="admin-tabs">' +
      '<button type="button" class="nav-tab" aria-selected="' + String(!isFees) + '" data-action="admin-tab" data-tab="projects" data-proto-id="admin-tab-projects">Projects</button>' +
      '<button type="button" class="nav-tab" aria-selected="' + String(isFees) + '" data-action="admin-tab" data-tab="fees" data-proto-id="admin-tab-fees">Fee conversions</button>' +
      "</nav>" +
      (isFees
        ? '<section class="card-panel" data-proto-id="admin-fee-conversions"><h2 class="section-h2">Fee conversions</h2>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>ID</th><th>Chain</th><th>From</th><th>To</th><th>Route</th><th>Status</th></tr></thead><tbody>' +
          DATA.adminQueue.feeConversions
            .map(function (fc) {
              return '<tr><td class="mono">' + esc(fc.id) + "</td><td>" + esc(fc.chain) + '</td><td class="mono">' + esc(fc.fromAmount) + '</td><td class="mono">' + esc(fc.toAmount) + "</td><td>" + esc(fc.route) + '</td><td><span class="chip ' + (fc.status === "Settled" ? "chip-ok" : "chip-warn") + '">' + esc(fc.status) + "</span></td></tr>";
            })
            .join("") +
          "</tbody></table></div></section>"
        : '<section class="card-panel" data-proto-id="admin-applications"><h2 class="section-h2">Activation clearance &amp; vetting</h2>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Repository</th><th>Applicant</th><th>Slopbot</th><th>Security</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          DATA.adminQueue.applications
            .map(function (app) {
              return (
                '<tr><td class="mono">' + esc(app.repo) + "</td><td>@" + esc(app.applicant) + '</td><td><span class="chip chip-ok">' + esc(app.slopbot) + '</span></td><td><span class="chip ' + (app.security === "Verified" ? "chip-ok" : "chip-warn") + '">' + esc(app.security) + "</span></td>" +
                "<td>" + esc(app.status) + "</td>" +
                '<td><button type="button" class="btn btn-xs" data-action="approve-app" data-id="' + esc(app.id) + '">' + (app.status === "Cleared" ? "Cleared" : "Approve") + "</button></td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div></section>" +
          '<section class="card-panel" data-proto-id="admin-incomplete-assessments"><h2 class="section-h2">Incomplete assessments</h2>' +
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Pull request</th><th>Reason</th><th class="num-col">Attempts</th><th>Queued</th></tr></thead><tbody>' +
          DATA.adminQueue.incompleteAssessments
            .map(function (ia) {
              return '<tr><td class="mono">' + esc(ia.pr) + "</td><td>" + esc(ia.reason) + '</td><td class="num-col">' + ia.attempts + '</td><td class="muted-text">' + esc(ia.queuedAt) + "</td></tr>";
            })
            .join("") +
          "</tbody></table></div></section>") +
      "</main>"
    );
  }

  // ---------------- VIEW: VETTING EVIDENCE (/vetting-evidence) ----------------
  function renderVettingEvidence() {
    var session = currentSession();
    var headerHtml =
      '<div class="page-header">' +
      '<h1 class="page-title">' + iconSvg("lock", 26) + " Vetting evidence</h1>" +
      '<span class="chip chip-warn" data-proto-id="vetting-hostile-chip">' + iconSvg("alert", 14) + " Hostile content</span>" +
      "</div>";

    if (session.status !== "signedIn") {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-vetting-evidence">' +
        headerHtml +
        renderSignInInPlace("Sign in to inspect private vetting evidence. Each object read requires a fresh audited grant.") +
        "</main>"
      );
    }

    var v = state.vetting;
    var ev = DATA.vettingEvidence;
    var inventoryHtml = "";

    if (v.lookup) {
      if (state.dataMode === "loading") {
        inventoryHtml = renderSkeletonList(3);
      } else if (state.dataMode === "error") {
        inventoryHtml =
          '<div class="alert alert-destructive" role="alert" data-proto-id="vetting-error-alert">' +
          '<span>Evidence could not be loaded: Scanner service unavailable. ' +
          '<button type="button" class="btn-link" data-action="edit-vetting-lookup">Edit</button> ' +
          '<button type="button" class="btn-link" data-action="set-data-happy">Retry</button></span>' +
          "</div>";
      } else {
        inventoryHtml = ev.runs
          .map(function (run) {
            var runAssessment = v.lookup.assessmentId || run.assessmentId;
            var runId = v.lookup.runId || run.runId;
            var retentionHtml = run.permanentAdmissionEvidence
              ? '<span class="chip">Permanent</span> Grant per read.'
              : run.expiresAt === null
              ? '<span class="chip">' + iconSvg("clock", 12) + " Open · +90d after close</span>"
              : '<span class="chip">' + iconSvg("clock", 12) + " Expires " + esc(run.expiresAt) + "</span>";
            var objects = state.dataMode === "empty" ? [] : run.objects;
            var selectedObj = objects.find(function (o) { return o.sha256 === v.selectedSha; }) || null;
            var downloadMode = selectedObj && (selectedObj.streamed || selectedObj.contentType === "application/octet-stream");

            return (
              '<section class="card-panel" data-proto-id="vetting-run-card">' +
              '<h2 class="section-h2">Evidence inventory</h2>' +
              '<details class="disclosure" data-proto-id="vetting-run-details">' +
              '<summary><span>Details</span>' + iconSvg("chevronDown", 16) + "</summary>" +
              '<div class="disclosure-body">' +
              '<dl class="facts-grid">' +
              "<dt>Run</dt><dd class=\"mono\">" + esc(runId) + "</dd>" +
              "<dt>Assessment</dt><dd class=\"mono\">" + esc(runAssessment) + "</dd>" +
              "<dt>Inventory hash</dt><dd class=\"mono\" style=\"font-size:12px\">" + esc(run.manifestSha256) + "</dd>" +
              "<dt>Policy</dt><dd>" + esc(ev.policyVersion) + "</dd>" +
              "</dl>" +
              '<p class="muted-text" style="margin:0">' + retentionHtml + "</p>" +
              '<p class="muted-text" style="margin:0">' + esc(ev.retentionBoundary) + "</p>" +
              "</div></details>" +
              '<p class="row-wrap" style="margin:0;font-size:14px">' +
              '<span class="chip ' + (run.assembly.retained ? "chip-info" : "chip-warn") + '">' +
              iconSvg(run.assembly.retained ? "lock" : "alert", 13) +
              (run.assembly.retained ? " Assembly retained" : " Assembly unverified") +
              "</span>" +
              "<span>" + esc(run.assembly.reason) + " Clean admission unavailable.</span>" +
              "</p>" +
              (objects.length === 0
                ? '<p class="muted-text" style="margin:0">No retained objects.</p>'
                : '<ul class="evidence-obj-list" aria-label="Retained objects" data-proto-id="vetting-objects-list">' +
                  objects
                    .map(function (obj) {
                      var isSel = v.selectedSha === obj.sha256;
                      return (
                        '<li><button type="button" class="evidence-obj-btn" aria-pressed="' + String(isSel) + '" data-action="select-vetting-obj" data-sha="' + esc(obj.sha256) + '" data-proto-id="vetting-obj-' + esc(obj.label) + '">' +
                        '<span style="display:flex;flex-direction:column;min-width:0"><strong style="font-size:14px">' + esc(obj.label) + '</strong>' +
                        '<span class="muted-text" style="font-size:12px">' + esc(obj.kind) + " · " + obj.sizeBytes.toLocaleString("en-US") + " bytes</span></span>" +
                        (obj.state !== "stored-unverified" ? '<span class="chip chip-warn">' + esc(obj.state.replace(/-/g, " ")) + "</span>" : "") +
                        "</button></li>"
                      );
                    })
                    .join("") +
                  "</ul>") +
              (selectedObj
                ? '<article class="card-panel" style="background:var(--background)" data-proto-id="vetting-audited-object">' +
                  '<header class="row-between"><h3 class="section-h2" style="font-size:17px">' + esc(selectedObj.label) + '</h3>' +
                  '<span class="chip chip-warn">' + iconSvg("lock", 12) + " Unverified</span></header>" +
                  '<dl class="facts-grid">' +
                  "<dt>Type</dt><dd>" + esc(selectedObj.kind) + " · " + esc(selectedObj.contentType) + "</dd>" +
                  "<dt>Size</dt><dd>" + selectedObj.sizeBytes.toLocaleString("en-US") + " bytes</dd>" +
                  "<dt>SHA-256</dt><dd class=\"mono\" style=\"font-size:12px\">" + esc(selectedObj.sha256) + "</dd>" +
                  "</dl>" +
                  '<div style="display:flex;flex-direction:column;gap:0.75rem">' +
                  '<div class="field"><label class="field-label" for="vetting-reason-input">Reason (audited · min 8 chars)</label>' +
                  '<input id="vetting-reason-input" class="input" type="text" placeholder="Inspect quarantined postinstall hook for admission review" value="' + esc(v.reason) + '" data-bind="vetting-reason"/></div>' +
                  '<div><button type="button" class="btn btn-secondary btn-sm" data-action="inspect-vetting-obj" data-sha="' + esc(selectedObj.sha256) + '" data-proto-id="vetting-inspect-btn">' +
                  iconSvg(downloadMode ? "download" : "eye", 15) +
                  (downloadMode ? " Download" : " Read") +
                  "</button></div></div>" +
                  (v.readError ? '<div class="alert alert-destructive" role="alert">' + esc(v.readError) + "</div>" : "") +
                  (v.readStatus
                    ? '<p role="status" class="row-wrap" style="margin:0;font-size:14px"><span class="chip chip-ok">' + iconSvg("check", 13) + " Verified</span>" +
                      (v.readStatus === "verified-download" ? " <span>Do not execute</span>" : "") + "</p>"
                    : "") +
                  (v.readText !== null
                    ? '<textarea aria-label="' + esc(selectedObj.label) + ' verified content" readonly rows="8" class="textarea mono" style="font-size:12px">' + esc(v.readText) + "</textarea>"
                    : "") +
                  "</article>"
                : "") +
              "</section>"
            );
          })
          .join("");
      }
    }

    return (
      '<main class="shell-lg page-main" data-proto-id="view-vetting-evidence">' +
      headerHtml +
      '<details class="disclosure"' + (v.findOpen ? " open" : "") + ' data-proto-id="vetting-find-disclosure">' +
      '<summary data-action="toggle-vetting-find"><span>Find evidence</span>' + iconSvg("chevronDown", 16) + "</summary>" +
      '<div class="disclosure-body">' +
      '<div class="field"><label class="field-label" for="vetting-assessment-input">Assessment ID</label>' +
      '<input id="vetting-assessment-input" class="input mono" type="text" value="' + esc(v.assessmentId) + '" data-bind="vetting-assessment"/></div>' +
      '<div class="field"><label class="field-label" for="vetting-run-input">Run ID</label>' +
      '<input id="vetting-run-input" class="input mono" type="text" value="' + esc(v.runId) + '" data-bind="vetting-run"/></div>' +
      '<div><button type="button" class="btn btn-sm" data-action="load-vetting-evidence" data-proto-id="vetting-load-btn">Load</button></div>' +
      "</div></details>" +
      inventoryHtml +
      "</main>"
    );
  }

  // ---------------- VIEW: STANDING DEPOSIT (/deposit) ----------------
  function renderStandingDeposit() {
    var session = currentSession();
    var sd = DATA.standingDeposit;
    var st = state.standingDeposit;

    var coverLabels = {
      watch: "Covered",
      pending: "Closed with " + sd.keepFeeLabel + " — in " + sd.strikeGraceHours + "h grace window",
      clear: "Cleared",
      strike: "Deposit kept",
    };

    var termsHtml =
      '<section aria-label="How a standing deposit works" class="card-panel" data-proto-id="deposit-terms">' +
      '<h2 class="section-h2">How it works</h2>' +
      '<ul class="muted-text" style="margin:0;padding-left:1.35rem;display:flex;flex-direction:column;gap:0.55rem">' +
      "<li>You post one deposit of SLOP on " + esc(sd.network) + ", worth 10 US dollars at Slop's published SLOP rate when you ask for it. While it stands, Slopbot does not ask you the submission fee on a project that accepts standing deposits, once you have had a pull request merged there. Up to " + sd.openCap + " covered pull requests can be open at once; the next one is asked the usual fee.</li>" +
      "<li>It is kept only if a maintainer closes a covered pull request without a merge within " + sd.strikeWindowDays + " days and adds " + esc(sd.keepFeeLabel) + ", and both still stand " + sd.strikeGraceHours + " hours later. The whole deposit is then sent to the burn address and coverage ends. An ordinary close costs nothing.</li>" +
      "<li>You can withdraw it at any time. New pull requests stop being covered at once, and the deposit is sent back to the wallet that paid it " + sd.withdrawWaitDays + " days later, unless a covered pull request closed with " + esc(sd.keepFeeLabel) + " is still pending.</li>" +
      "<li>Coverage of new pull requests ends " + sd.coverDays + " days after payment, and the deposit is then sent back the same way. If nothing settles it, the wallet that paid can take it back from the deposit contract " + sd.reclaimDays + " days after the deposit.</li>" +
      '<li>A deposit of another token, or of less than the amount shown here, does not count. The only valid deposit contract is the address shown on this page: <code class="mono" style="color:var(--foreground);font-size:12px;word-break:break-all">' + esc(sd.contract) + "</code>. Nobody from Slop sends a payment address in a message.</li>" +
      "<li>An AI agent does not move money. It hands this page to the person it works for.</li>" +
      "</ul></section>";

    var bodyHtml = "";
    if (session.status !== "signedIn") {
      bodyHtml = renderSignInInPlace("Sign in to post or manage your standing deposit.");
    } else if (state.dataMode === "loading") {
      bodyHtml = renderSkeletonList(3);
    } else if (state.dataMode === "error") {
      bodyHtml =
        '<div class="alert alert-destructive" role="alert" data-proto-id="deposit-error-alert">' +
        "<span>The standing deposit is unavailable. Try again.</span>" +
        '<button type="button" class="btn btn-outline btn-xs" data-action="set-data-happy">Try again</button>' +
        "</div>";
    } else {
      var paidCard = "";
      if (st.mode === "paid" || st.mode === "withdrawing") {
        paidCard =
          '<section aria-label="Standing deposit status" class="card-panel" data-proto-id="deposit-paid-card">' +
          '<h2 class="section-h2">Paid</h2>' +
          '<p class="muted-text" style="margin:0">' + esc(st.amount) + " on " + esc(sd.network) + ", recorded " + esc(sd.paidAt) + " as deposit " + sd.depositId + ". Its block is final.</p>" +
          '<p style="margin:0"><a class="text-link" href="' + esc(sd.depositTxUrl) + '" target="_blank" rel="noreferrer">Deposit transaction</a></p>' +
          (st.mode === "paid"
            ? '<p style="margin:0;font-size:14px">It covers your new pull requests until ' + esc(sd.coverEndsAt) + ", unless you withdraw it sooner.</p>"
            : '<p style="margin:0;font-size:14px">Withdrawal requested on ' + esc(sd.withdrawRequestedAt) + ". It is due back to the wallet that paid it on " + esc(sd.withdrawDueBackAt) + ", unless a covered pull request closed with " + esc(sd.keepFeeLabel) + " is still pending.</p>") +
          "</section>";
      }

      var dueCard = "";
      if (st.mode === "due") {
        dueCard =
          '<section aria-label="Standing deposit due" class="card-panel" data-proto-id="deposit-due-card">' +
          '<h2 class="section-h2">Deposit due</h2>' +
          '<p class="muted-text" style="margin:0"><strong style="color:var(--foreground)">' + esc(st.amount) + "</strong> on " + esc(sd.network) + ".</p>" +
          (st.quoteChanged && !st.payOpen
            ? '<p class="muted-text" style="margin:0">Slop\'s published SLOP rate changed since this deposit was asked; at the rate now it is ' + esc(sd.quote) + '. ' +
              '<button type="button" class="btn btn-secondary btn-xs" data-action="deposit-update-amount">Update the amount</button></p>'
            : "") +
          '<dl class="facts-grid">' +
          '<dt>Contract</dt><dd class="mono" style="font-size:12px">' + esc(sd.contract) + "</dd>" +
          '<dt>Token</dt><dd class="mono" style="font-size:12px">' + esc(sd.token) + "</dd>" +
          '<dt>If kept, it goes to</dt><dd class="mono" style="font-size:12px">' + esc(sd.keptTo) + "</dd>" +
          "</dl>" +
          (st.payOpen
            ? '<div class="card-panel" style="background:var(--background)" data-proto-id="deposit-pay-form">' +
              '<p class="muted-text" style="margin:0">Send exactly <strong class="mono" style="color:var(--foreground)">' + esc(st.amount) + "</strong> to deposit contract <code class=\"mono\">" + esc(sd.contract) + "</code> on " + esc(sd.network) + ".</p>" +
              '<div class="row-wrap"><button type="button" class="btn btn-sm" data-action="deposit-mark-paid" data-proto-id="deposit-confirm-pay-btn">Confirm &amp; send deposit</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-action="deposit-toggle-pay">Cancel</button></div></div>'
            : '<div class="row-wrap">' +
              '<button type="button" class="btn btn-sm" data-action="deposit-toggle-pay" data-proto-id="deposit-pay-wallet-btn">Pay from a wallet</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="deposit-refresh-quote">Refresh quote</button>' +
              '<button type="button" class="btn btn-outline btn-sm" data-action="deposit-check-status">Check payment status</button>' +
              "</div>") +
          "</section>";
      }

      var withdrawSection = "";
      if (st.mode === "paid") {
        withdrawSection =
          '<section aria-label="Withdraw standing deposit" data-proto-id="deposit-withdraw-section">' +
          (st.confirmWithdraw
            ? '<div class="card-panel" data-proto-id="deposit-withdraw-confirm">' +
              '<p style="margin:0;font-size:14px">Withdrawing stops coverage of new pull requests immediately. Your deposit is returned ' + sd.withdrawWaitDays + " days later unless a covered pull request is pending a strike.</p>" +
              '<div class="row-wrap">' +
              '<button type="button" class="btn btn-destructive btn-xs" data-action="deposit-confirm-withdraw" data-proto-id="deposit-confirm-withdraw-btn">Confirm withdrawal</button>' +
              '<button type="button" class="btn btn-ghost btn-xs" data-action="deposit-cancel-withdraw">Cancel</button>' +
              "</div></div>"
            : '<button type="button" class="btn btn-outline btn-sm" data-action="deposit-open-withdraw" data-proto-id="deposit-withdraw-btn">Withdraw standing deposit</button>') +
          "</section>";
      }

      var requestSection = "";
      if (st.mode === "finished") {
        requestSection =
          '<div data-proto-id="deposit-request-section">' +
          '<button type="button" class="btn btn-sm" data-action="deposit-request" data-proto-id="deposit-request-btn">Ask for a standing deposit of ' + esc(sd.quote) + "</button>" +
          "</div>";
      }

      var covers = state.dataMode === "empty" ? [] : sd.covers;
      var coversSection =
        covers.length === 0
          ? ""
          : '<section aria-label="Covered pull requests" class="card-panel" data-proto-id="deposit-covers-table">' +
            '<h2 class="section-h2">Covered pull requests</h2>' +
            '<div class="table-wrap"><table class="data-table"><thead><tr><th>Pull request</th><th>State</th></tr></thead><tbody>' +
            covers
              .map(function (c) {
                var chipCls = c.state === "watch" ? "chip-ok" : c.state === "pending" ? "chip-warn" : c.state === "strike" ? "chip-destructive" : "";
                return (
                  '<tr><td><a class="text-link mono" href="https://github.com/' + esc(c.repository) + "/pull/" + c.pullNumber + '" target="_blank" rel="noreferrer">' + esc(c.repository) + " #" + c.pullNumber + "</a></td>" +
                  '<td><span class="chip ' + chipCls + '">' + esc(coverLabels[c.state] || c.state) + "</span></td></tr>"
                );
              })
              .join("") +
            "</tbody></table></div></section>";

      bodyHtml = paidCard + dueCard + withdrawSection + requestSection + coversSection;
    }

    return (
      '<main class="shell-md page-main" data-proto-id="view-deposit">' +
      '<div class="page-header">' +
      '<h1 class="page-title">' + iconSvg("shield", 26) + " Standing deposit</h1>" +
      (session.status === "signedIn"
        ? '<div class="proto-seg" data-proto-id="deposit-mode-switch">' +
          [["paid", "Paid"], ["due", "Due"], ["withdrawing", "Withdrawing"], ["finished", "New"]].map(function (opt) {
            return '<button type="button" class="' + (st.mode === opt[0] ? "active" : "") + '" data-action="set-deposit-mode" data-mode="' + opt[0] + '">' + opt[1] + "</button>";
          }).join("") +
          "</div>"
        : "") +
      "</div>" +
      '<p class="muted-text" style="margin:0">One refundable SLOP deposit that stands in for the submission fee on your pull requests.</p>' +
      termsHtml +
      bodyHtml +
      "</main>"
    );
  }

  // ---------------- VIEW: RECEIPTS (/receipts) ----------------
  function formatReceiptMonth(ym) {
    var parts = ym.split("-");
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var idx = Number(parts[1]) - 1;
    return (months[idx] || ym) + " " + (parts[0] || "");
  }

  function formatReceiptDay(iso) {
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }

  function shortTxHash(tx) {
    return tx.length > 20 ? tx.slice(0, 10) + "…" + tx.slice(-8) : tx;
  }

  function renderReceipts() {
    var rec = DATA.receipts;
    var contentHtml = "";

    if (state.dataMode === "loading") {
      contentHtml = renderSkeletonList(4);
    } else if (state.dataMode === "error") {
      contentHtml =
        '<div class="alert alert-destructive" role="alert" data-proto-id="receipts-error-alert">' +
        "<span>The receipts could not be loaded. Please try again shortly.</span>" +
        '<button type="button" class="btn btn-outline btn-xs" data-action="set-data-happy" data-proto-id="receipts-retry-btn">Try again</button>' +
        "</div>";
    } else if (state.dataMode === "empty" || !rec.items.length) {
      contentHtml = '<p class="muted-text" data-proto-id="receipts-empty">The first receipt appears here when a project pays an outside contributor.</p>';
    } else {
      var newestFirst = rec.items.slice().sort(function (a, b) {
        return a.firstSentAt < b.firstSentAt ? 1 : a.firstSentAt > b.firstSentAt ? -1 : 0;
      });
      contentHtml =
        '<p class="muted-text" style="margin:0;font-size:12px">Rebuilt ' + esc(formatReceiptDay(rec.builtAt)) + " from slop.cash's public payment record.</p>" +
        '<p class="muted-text" style="margin:0">Each receipt below is one month in which a project on Slop Cash sent money from its own vault to people outside the project for work the project merged. It names who received what and links every transaction.</p>' +
        newestFirst
          .map(function (r) {
            var sent = r.firstSentAt.slice(0, 10) === r.lastSentAt.slice(0, 10)
              ? formatReceiptDay(r.firstSentAt)
              : formatReceiptDay(r.firstSentAt) + " to " + formatReceiptDay(r.lastSentAt);
            var peopleText = r.contributors === 1 ? "1 outside contributor" : r.contributors + " outside contributors";
            var feeText = r.feeExact
              ? r.fee + " " + r.asset + ". Slop takes 2% of each award before the contributor is sent the rest."
              : "About " + r.fee + " " + r.asset + ", worked out from the amounts received (Slop takes 2% of each award before the contributor is sent the rest). The public record gives fees per project, not per month.";
            var mergeText = !r.merges || !r.merges.repositories.length
              ? "No merge figures were on record when this receipt was published."
              : "In the " + r.merges.windowDays + " days to " + formatReceiptDay(r.merges.asOf) + ", the day this receipt was published: " +
                r.merges.repositories
                  .map(function (repo) {
                    var cnt = repo.mergedOutside >= 300 ? "300 or more" : String(repo.mergedOutside);
                    var med = repo.medianHours === null ? "" : ", median time from opening to merge " + (repo.medianHours < 1 ? "under an hour" : repo.medianHours < 48 ? Math.round(repo.medianHours) + " hours" : Math.round(repo.medianHours / 24) + " days");
                    return repo.repository + ": " + cnt + " pull " + (repo.mergedOutside === 1 ? "request" : "requests") + " from outside contributors merged" + med;
                  })
                  .join("; ") +
                ". The site keeps a rolling " + r.merges.windowDays + "-day figure, not one per calendar month.";
            var notes = [];
            if (r.own) {
              notes.push("Not counted above: " + (r.own.payments === 1 ? "1 payment" : r.own.payments + " payments") + " in the same month, " + r.own.total + " " + r.asset + " in all, sent to the project's own owner or a Slop team account.");
            }
            if (r.privateRecords) {
              notes.push("Some recipients keep their Slop record private. They are not listed, so the real number of contributors and the real total are higher than the figures here.");
            }
            if (r.reserved) {
              notes.push(r.reserved + " " + r.asset + " more is held in the project's vault for contributors who have no wallet on file for this network. It is sent when they register one, and is not part of this receipt until then.");
            }

            return (
              '<section id="' + esc(r.anchor) + '" class="card-panel" data-proto-id="receipt-' + esc(r.anchor) + '">' +
              '<div><h2 class="section-h2">' + esc(r.project) + ", " + esc(formatReceiptMonth(r.month)) + "</h2>" +
              '<p class="muted-text" style="margin:0.25rem 0 0;font-size:12px">Sent ' + esc(sent) + ' · <a class="text-link" href="#receipts#' + esc(r.anchor) + '">link to this receipt</a></p></div>' +
              '<dl class="facts-grid">' +
              '<dt>Project</dt><dd><a class="text-link" href="#projects/' + esc(r.projectId) + '">' + esc(r.project) + "</a></dd>" +
              "<dt>For work merged in</dt><dd>" + esc(formatReceiptMonth(r.month)) + "</dd>" +
              "<dt>Asset and network</dt><dd>" + esc(r.asset) + " on " + esc(r.networkName) + (r.stable ? "" : " (the project's own token)") + "</dd>" +
              "<dt>Total sent</dt><dd>" + esc(r.total) + " " + esc(r.asset) + " to " + esc(peopleText) + "</dd>" +
              "<dt>Fee Slop took</dt><dd>" + esc(feeText) + "</dd>" +
              "</dl>" +
              '<div class="table-wrap"><table class="data-table"><thead><tr><th>Contributor</th><th class="num-col">Received</th><th>Transaction</th></tr></thead><tbody>' +
              r.recipients
                .map(function (p) {
                  return (
                    "<tr><td>" +
                    (p.login ? '<a class="text-link" href="#contributors/' + esc(p.login) + '">' + esc(p.login) + "</a>" : "An account the site did not name") +
                    '</td><td class="num-col">' + esc(p.received) + " " + esc(r.asset) + "</td>" +
                    '<td>' +
                    p.transactions
                      .map(function (t) {
                        return '<a class="text-link mono" style="font-size:12px" href="' + esc(t.url) + '" target="_blank" rel="noreferrer">' + esc(shortTxHash(t.id)) + "</a>";
                      })
                      .join("<br/>") +
                    "</td></tr>"
                  );
                })
                .join("") +
              "</tbody></table></div>" +
              '<p class="muted-text" style="margin:0;font-size:12px">Amounts are what each contributor received, after the fee. Each transaction was confirmed final on ' + esc(r.networkName) + " before this receipt was published.</p>" +
              '<p class="muted-text" style="margin:0;font-size:12px">Merging at this project: ' + esc(mergeText) + "</p>" +
              notes.map(function (n) { return '<p class="muted-text" style="margin:0;font-size:12px">' + esc(n) + "</p>"; }).join("") +
              "</section>"
            );
          })
          .join("") +
        '<section class="card-panel"><h2 class="section-h2" style="font-size:16px">When a month gets a receipt</h2>' +
        '<ul class="muted-text" style="margin:0;padding-left:1.35rem;display:flex;flex-direction:column;gap:0.4rem">' +
        "<li>The payment is on slop.cash's public record of finalized vault payments, for a named month of work, on a main network.</li>" +
        "<li>At least one recipient is neither the project's own owner nor a Slop team account.</li>" +
        "<li>The site names every recipient of the month, and each counted transaction was checked on chain and found final when this page was rebuilt.</li>" +
        "</ul></section>" +
        '<section class="card-panel"><h2 class="section-h2" style="font-size:16px">What these receipts do not show</h2>' +
        '<ul class="muted-text" style="margin:0;padding-left:1.35rem;display:flex;flex-direction:column;gap:0.4rem">' +
        "<li>Private allocations. How a month's pool is split among contributors before it is sent is private; a receipt shows only what was sent.</li>" +
        "<li>Recipients who keep their Slop record private. Where a project has some, its receipt says so.</li>" +
        "<li>Awards not yet claimed. Money held in a vault for a contributor with no wallet on file appears only once it is sent.</li>" +
        "<li>Payments to a project's own owner or to Slop team accounts. They are named in a note and left out of the totals.</li>" +
        '<li>Security bounties, withdrawals by a project owner, and the August 2026 transfers that were sent directly from a wallet. Those are on the <a class="text-link" href="#record">live record</a>.</li>' +
        "<li>Anything about later months. A receipt records a payment that happened and says nothing about the next one.</li>" +
        "</ul>" +
        '<p class="muted-text" style="margin:0;font-size:12px">The receipts are rebuilt with every slop.cash release, so a new payment can take some hours to appear.</p>' +
        "</section>";
    }

    return (
      '<main class="shell-lg page-main" data-proto-id="view-receipts">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("receipt", 26) + " Receipts</h1></div>" +
      contentHtml +
      "</main>"
    );
  }

  // ---------------- AGENT ACCESS, PAID CHECKS AND SLOP DISTRIBUTION HELPERS ----------------
  function checkKind(id) {
    return DATA.humanCheckKinds.find(function (k) { return k.id === id; }) || DATA.humanCheckKinds[0];
  }

  function checkNetwork(id) {
    return DATA.humanCheckNetworks.find(function (n) { return n.id === id; }) || DATA.humanCheckNetworks[0];
  }

  function parseFeeMicro(text) {
    var t = String(text || "").trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
    var parts = t.split(".");
    var cents = Number(parts[0]) * 100 + Number(((parts[1] || "") + "00").slice(0, 2));
    var micro = cents * 10000;
    return micro >= 1000000 && micro <= 500000000 ? micro : null;
  }

  function formatMicro(micro) {
    var whole = Math.floor(micro / 1000000);
    var frac = String(micro % 1000000).padStart(6, "0").replace(/0+$/, "");
    while (frac.length < 2) frac += "0";
    return whole.toLocaleString("en-US") + "." + frac;
  }

  function checkerMicro(feeMicro, shareBps) {
    return Math.floor((feeMicro * shareBps) / 10000);
  }

  function sharePercent(shareBps) {
    return (shareBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
  }

  function phaseChip(phase) {
    var tone = { Open: "chip-info", Claimed: "chip-info", Delivered: "chip-warn", Disputed: "chip-destructive", Released: "chip-ok", Refunded: "chip-gold", Cancelled: "" }[phase] || "";
    return '<span class="chip ' + tone + '">' + esc(phase) + "</span>";
  }

  function optedInKinds() {
    return DATA.humanCheckKinds.filter(function (k) { return state.checksOptIn.kinds[k.id]; }).map(function (k) { return k.id; });
  }

  function computeDistribution(ex) {
    var amount = ex.quarterAcquired + ex.carryIn;
    var cap = Math.floor((amount * ex.capBps) / 10000);
    var rows = ex.projects.map(function (p) { return { project: p, part: 0, cappedRound: 0 }; });
    var active = rows.filter(function (r) { return r.project.weight > 0; });
    var remaining = amount;
    var round = 0;
    while (active.length > 0 && remaining > 0) {
      round += 1;
      var total = active.reduce(function (sum, r) { return sum + r.project.weight; }, 0);
      var over = active.filter(function (r) { return remaining * r.project.weight > cap * total; });
      if (over.length > 0) {
        over.forEach(function (r) { r.part = cap; r.cappedRound = round; });
        remaining -= cap * over.length;
        active = active.filter(function (r) { return r.cappedRound === 0; });
        continue;
      }
      var placed = 0;
      active.forEach(function (r) {
        r.part = Math.floor((remaining * r.project.weight) / total);
        r.remainder = (remaining * r.project.weight) % total;
        placed += r.part;
      });
      active
        .slice()
        .sort(function (a, b) { return b.remainder - a.remainder || (a.project.id < b.project.id ? -1 : 1); })
        .slice(0, remaining - placed)
        .forEach(function (r) { r.part += 1; });
      remaining = 0;
      active = [];
    }
    rows.forEach(function (r) {
      r.maintainers = r.project.maintainerDecisions ? Math.floor(r.part / 4) : 0;
      r.contributors = r.part - r.maintainers;
    });
    var placedTotal = rows.reduce(function (sum, r) { return sum + r.part; }, 0);
    return { amount: amount, cap: cap, rows: rows, placed: placedTotal, carryOut: amount - placedTotal };
  }

  function slop(n) {
    return n.toLocaleString("en-US") + " SLOP";
  }

  function renderDistributionExample() {
    var ex = DATA.slopDistribution;
    var d = computeDistribution(ex);
    var maintTotal = d.rows.reduce(function (s, r) { return s + r.maintainers; }, 0);
    var contribTotal = d.rows.reduce(function (s, r) { return s + r.contributors; }, 0);
    return (
      '<section class="card-panel" data-proto-id="buyback-distribution-example">' +
      '<h2 class="section-h2">Worked example: one month\'s contributor share</h2>' +
      '<dl class="facts-grid" data-proto-id="distribution-example-facts">' +
      "<dt>Month</dt><dd>" + esc(ex.month) + "</dd>" +
      "<dt>Quarter of SLOP acquired that month</dt><dd class=\"mono\">" + slop(ex.quarterAcquired) + "</dd>" +
      "<dt>Carried in from the month before</dt><dd class=\"mono\">" + slop(ex.carryIn) + "</dd>" +
      "<dt>Month's amount</dt><dd class=\"mono\">" + slop(d.amount) + "</dd>" +
      "<dt>Cap per project (20%)</dt><dd class=\"mono\">" + slop(d.cap) + "</dd>" +
      "</dl>" +
      '<div class="table-wrap"><table class="data-table" data-proto-id="distribution-example-table"><thead><tr><th>Project</th><th class="num-col">Weight (reserved or paid)</th><th>Cap</th><th class="num-col">Project part</th><th class="num-col">Maintainers (25%)</th><th class="num-col">Contributors</th></tr></thead><tbody>' +
      d.rows
        .map(function (r) {
          var p = r.project;
          var capText = p.tokenPool
            ? "Token pool: no weight"
            : r.cappedRound > 0
            ? "Capped in round " + r.cappedRound
            : "Under the cap";
          return (
            '<tr data-proto-id="distribution-row-' + esc(p.id) + '"><td><strong>' + esc(p.name) + "</strong></td>" +
            '<td class="num-col mono">' + (p.tokenPool ? "0 (" + esc(p.asset) + ")" : p.weight.toLocaleString("en-US") + " " + esc(p.asset)) + "</td>" +
            '<td class="muted-text">' + esc(capText) + "</td>" +
            '<td class="num-col mono">' + r.part.toLocaleString("en-US") + "</td>" +
            '<td class="num-col mono">' + r.maintainers.toLocaleString("en-US") + (p.maintainerDecisions || r.part === 0 ? "" : " (no outside decisions)") + "</td>" +
            '<td class="num-col mono">' + r.contributors.toLocaleString("en-US") + "</td></tr>"
          );
        })
        .join("") +
      '<tr data-proto-id="distribution-row-total"><td><strong>Total</strong></td><td></td><td></td>' +
      '<td class="num-col mono"><strong>' + d.placed.toLocaleString("en-US") + "</strong></td>" +
      '<td class="num-col mono"><strong>' + maintTotal.toLocaleString("en-US") + "</strong></td>" +
      '<td class="num-col mono"><strong>' + contribTotal.toLocaleString("en-US") + "</strong></td></tr>" +
      "</tbody></table></div>" +
      '<p class="muted-text" style="margin:0" data-proto-id="distribution-example-check">Placed ' + slop(d.placed) + " + carried to the next month " + slop(d.carryOut) + " = " + slop(d.placed + d.carryOut) + ". Maintainers " + slop(maintTotal) + " + contributors " + slop(contribTotal) + " = " + slop(maintTotal + contribTotal) + ".</p>" +
      '<p class="muted-text" style="margin:0;font-size:12px" data-proto-id="distribution-example-note">elizaOS goes over 20% first, then Slop, then Escrow Guard; what they cannot take is shared again by weight. Escrow Guard had no outside pull request decided, so its maintainer quarter goes to contributors. Each member then receives their share of the project\'s maintainer or contributor part. Computed, not yet claimable.</p>' +
      "</section>"
    );
  }

  function renderSlopDistributionPayouts(session) {
    var ex = DATA.slopDistribution;
    var d = computeDistribution(ex);
    var rows = ex.members[session.githubLogin] || [];
    return (
      '<section class="card-panel" data-proto-id="payouts-slop-distribution">' +
      '<div class="row-between"><h2 class="section-h2">SLOP distribution</h2><a class="text-link" href="#buyback" data-proto-id="payouts-distribution-terms">How it is split</a></div>' +
      (rows.length === 0
        ? '<p class="muted-text" style="margin:0" data-proto-id="payouts-distribution-empty">No share in ' + esc(ex.month) + ".</p>"
        : '<div class="table-wrap"><table class="data-table" data-proto-id="payouts-distribution-table"><thead><tr><th>Project</th><th>Month</th><th>Part</th><th>Basis</th><th class="num-col">Amount</th><th>Status</th></tr></thead><tbody>' +
          rows
            .map(function (m, idx) {
              var row = d.rows.find(function (r) { return r.project.id === m.projectId; });
              var partAmount = m.part === "maintainers" ? row.maintainers : row.contributors;
              var amount = Math.floor((partAmount * m.numerator) / m.denominator);
              return (
                '<tr data-proto-id="payouts-distribution-row-' + idx + '"><td><strong>' + esc(row.project.name) + "</strong></td><td>" + esc(ex.month) + "</td>" +
                "<td>" + (m.part === "maintainers" ? "Maintainers" : "Contributors") + " · " + partAmount.toLocaleString("en-US") + '</td><td class="muted-text">' + esc(m.basis) + "</td>" +
                '<td class="num-col mono">' + slop(amount) + '</td><td><span class="chip chip-info">Computed · not yet claimable</span></td></tr>'
              );
            })
            .join("") +
          "</tbody></table></div>") +
      '<p class="muted-text" style="margin:0;font-size:12px" data-proto-id="payouts-distribution-note">A quarter of the SLOP the buyback acquires each month is shared by project weight and Points. It changes no Points or pool payment. No SLOP moves until a distributor contract is approved.</p>' +
      "</section>"
    );
  }

  function renderAgentAccessCard() {
    var ak = state.agentKey;
    var acc = DATA.agentAccess;
    var keyHtml;
    if (ak.revealed) {
      keyHtml =
        '<div class="alert alert-warn" role="status" data-proto-id="agent-key-revealed">' +
        '<div style="display:flex;flex-direction:column;gap:0.5rem;width:100%">' +
        "<strong>Copy your agent key now. It is shown once; Slop keeps only its hash.</strong>" +
        '<div class="command-block"><code class="command-text" style="font-size:13px" data-proto-id="agent-key-value">' + esc(ak.revealed) + "</code>" +
        '<button type="button" class="btn btn-sm" data-action="copy-prompt" data-prompt="' + esc(ak.revealed) + '" data-proto-id="agent-key-copy-btn">' + iconSvg("copy", 15) + "<span>Copy</span></button></div>" +
        '<div><button type="button" class="btn btn-outline btn-xs" data-action="agent-key-done" data-proto-id="agent-key-done-btn">I saved it</button></div>' +
        "</div></div>";
    } else if (ak.status === "active") {
      keyHtml =
        '<div class="row-between" data-proto-id="agent-key-active">' +
        '<div><strong class="mono">' + esc(acc.keyPrefix) + "••••••••" + esc(ak.suffix) + '</strong><div class="muted-text" style="font-size:12px">Created ' + esc(acc.createdAt) + " · last used " + esc(acc.lastUsed) + "</div></div>" +
        '<div class="row-wrap"><button type="button" class="btn btn-secondary btn-xs" data-action="agent-key-rotate" data-proto-id="agent-key-rotate-btn">Rotate</button>' +
        '<button type="button" class="btn btn-outline btn-xs" data-action="agent-key-revoke-ask" data-proto-id="agent-key-revoke-btn">Revoke</button></div></div>' +
        (ak.confirmRevoke
          ? '<div class="alert alert-destructive" role="alert" data-proto-id="agent-key-revoke-confirm"><span>Revoke this key? Any agent using it stops at once.</span><div class="row-wrap"><button type="button" class="btn btn-destructive btn-xs" data-action="agent-key-revoke-confirm" data-proto-id="agent-key-revoke-confirm-btn">Revoke key</button><button type="button" class="btn btn-outline btn-xs" data-action="agent-key-revoke-cancel" data-proto-id="agent-key-revoke-cancel-btn">Keep key</button></div></div>'
          : "");
    } else {
      keyHtml =
        '<div class="row-between" data-proto-id="agent-key-none"><span class="muted-text">' + (ak.revokedOnce ? "Key revoked. No agent can use it." : "No agent key.") + "</span>" +
        '<button type="button" class="btn btn-sm" data-action="agent-key-create" data-proto-id="agent-key-create-btn">' + iconSvg("key", 15) + "<span>Create agent key</span></button></div>";
    }
    return (
      '<section id="agent-access" class="card-panel" data-proto-id="settings-agent-access">' +
      '<h2 class="section-h2">Agent access</h2>' +
      '<p class="muted-text" style="margin:0">Your agent can find funded work, install a project\'s instructions, and read your own earnings and Points. The key is read only: it works only on <code>' + esc(originUrl() + acc.endpoint) + "</code> and never writes.</p>" +
      keyHtml +
      '<div class="table-wrap"><table class="data-table" data-proto-id="agent-access-tools"><thead><tr><th>Tool</th><th>Who can call it</th></tr></thead><tbody>' +
      acc.tools.map(function (t) { return '<tr data-proto-id="agent-tool-' + esc(t.name) + '"><td class="mono" style="font-size:12px">' + esc(t.name) + '</td><td class="muted-text">' + esc(t.access) + "</td></tr>"; }).join("") +
      "</tbody></table></div>" +
      '<div style="display:flex;flex-direction:column;gap:0.5rem" data-proto-id="agent-access-setup">' +
      acc.setupLines
        .map(function (s, idx) {
          return (
            '<div data-proto-id="agent-setup-' + idx + '"><span class="field-label">' + esc(s.client) + "</span>" +
            '<div class="command-block"><code class="command-text" style="font-size:12px">' + esc(s.line) + "</code>" +
            '<button type="button" class="btn btn-outline btn-xs" data-action="copy-prompt" data-prompt="' + esc(s.line) + '" data-proto-id="agent-setup-copy-' + idx + '">Copy</button></div></div>'
          );
        })
        .join("") +
      "</div>" +
      '<div data-proto-id="agent-access-questions"><span class="field-label">Ask your agent</span><ul style="margin:0.35rem 0 0;padding-left:1.1rem">' +
      acc.exampleQuestions.map(function (q, idx) { return '<li class="muted-text" data-proto-id="agent-question-' + idx + '">' + esc(q) + "</li>"; }).join("") +
      "</ul></div>" +
      '<div data-proto-id="agent-access-sample"><span class="field-label">Sample check_points answer</span><pre class="code-preview">' + esc(acc.sampleAnswer.join("\n")) + "</pre></div>" +
      "</section>"
    );
  }

  function renderPaidChecksCard() {
    var o = state.checksOptIn;
    return (
      '<section id="paid-checks" class="card-panel" data-proto-id="settings-paid-checks">' +
      '<h2 class="section-h2">Paid checks</h2>' +
      '<div class="switch-row"><span>Show me open checks I can take for a fee</span>' +
      '<button type="button" class="switch-btn" role="switch" aria-checked="' + String(o.enabled) + '" data-action="toggle-checks-optin" data-proto-id="paid-checks-switch"><span class="switch-thumb"></span></button></div>' +
      (o.enabled
        ? '<div style="display:flex;flex-direction:column;gap:0.5rem" data-proto-id="paid-checks-kinds">' +
          DATA.humanCheckKinds
            .map(function (k) {
              return '<label class="checkbox-row" data-proto-id="paid-checks-kind-' + esc(k.id) + '"><input type="checkbox" ' + (o.kinds[k.id] ? "checked" : "") + ' data-action="toggle-check-kind" data-kind="' + esc(k.id) + '"/><span>' + esc(k.label) + (k.handsOn ? ' <span class="muted-text">(hands-on: recording or log required)</span>' : "") + "</span></label>";
            })
            .join("") +
          (optedInKinds().length === 0 ? '<span class="field-error" data-proto-id="paid-checks-no-kind">Choose at least one kind to see open checks.</span>' : "") +
          "</div>"
        : "") +
      '<p class="muted-text" style="margin:0;font-size:12px">You keep the checker share shown on each request. Only you, signed in, can claim and deliver; agents cannot. Paid checks are not activated yet: no fee is held or paid. <a class="text-link" href="#checks" data-proto-id="paid-checks-open-link">Human checks</a></p>' +
      "</section>"
    );
  }

  // ---------------- VIEW: HUMAN CHECKS (/checks) ----------------
  function renderChecksNotice() {
    return '<div class="alert alert-warn" role="status" data-proto-id="checks-not-activated"><span>Not activated. Paid checks are specified, but no fee custody exists yet, so no request holds or pays money.</span></div>';
  }

  function renderCheckRow(c, me, withClaim) {
    var kind = checkKind(c.kind);
    var net = checkNetwork(c.network);
    var keeps = checkerMicro(c.feeMicro, c.shareBps);
    return (
      '<tr data-proto-id="check-row-' + esc(c.id) + '"><td><a class="text-link" href="#checks/' + esc(c.id) + '">' + esc(c.id) + "</a></td><td>" + esc(kind.label) + '</td><td class="mono" style="font-size:12px">' + esc(c.repo) + "</td>" +
      '<td class="num-col mono">' + formatMicro(c.feeMicro) + " " + esc(net.asset) + '</td><td class="num-col mono">' + formatMicro(keeps) + " (" + sharePercent(c.shareBps) + ")</td>" +
      "<td>" + phaseChip(c.phase) + "</td>" +
      (withClaim
        ? '<td><button type="button" class="btn btn-xs" data-action="claim-check" data-id="' + esc(c.id) + '" data-proto-id="claim-check-' + esc(c.id) + '">Claim</button></td>'
        : "") +
      "</tr>"
    );
  }

  function renderChecks() {
    var session = currentSession();
    if (session.status !== "signedIn" || session.wallet) {
      return (
        '<main class="shell-lg page-main" data-proto-id="view-checks">' +
        '<div class="page-header"><h1 class="page-title">' + iconSvg("userCheck", 26) + " Human checks</h1></div>" +
        renderSignInInPlace("Sign in with GitHub to request a check or take paid checks.") +
        "</main>"
      );
    }
    var me = session.githubLogin;
    var mine = DATA.humanChecks.filter(function (c) { return c.requester === me; });
    var claimed = DATA.humanChecks.filter(function (c) { return c.checker === me; });
    var kinds = optedInKinds();
    var open = DATA.humanChecks.filter(function (c) { return c.phase === "Open" && c.requester !== me && kinds.indexOf(c.kind) >= 0; });
    var head = '<thead><tr><th>Check</th><th>Kind</th><th>Repository</th><th class="num-col">Fee</th><th class="num-col">Checker keeps</th><th>State</th>';
    return (
      '<main class="shell-lg page-main" data-proto-id="view-checks">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("userCheck", 26) + ' Human checks</h1><a href="#checks/new" class="btn btn-sm" data-proto-id="checks-request-btn">' + iconSvg("plus", 15) + " Request a check</a></div>" +
      renderChecksNotice() +
      renderDataBanner() +
      (state.dataMode === "loading"
        ? renderSkeletonList(3)
        : '<section class="card-panel" data-proto-id="checks-mine">' +
          '<h2 class="section-h2">Your requests</h2>' +
          (mine.length === 0 || state.dataMode === "empty"
            ? '<p class="muted-text" style="margin:0" data-proto-id="checks-mine-empty">No requests yet.</p>'
            : '<div class="table-wrap"><table class="data-table">' + head + "</tr></thead><tbody>" + mine.map(function (c) { return renderCheckRow(c, me, false); }).join("") + "</tbody></table></div>") +
          "</section>" +
          '<section class="card-panel" data-proto-id="checks-open">' +
          '<h2 class="section-h2">Open checks you can take</h2>' +
          (!state.checksOptIn.enabled
            ? '<p class="muted-text" style="margin:0" data-proto-id="checks-open-optin">Taking paid checks is off. <a class="text-link" href="#account/paid-checks" data-proto-id="checks-open-settings-link">Turn it on in Settings</a> and choose the kinds you take.</p>'
            : kinds.length === 0
            ? '<p class="muted-text" style="margin:0" data-proto-id="checks-open-nokinds">Choose the kinds you take in <a class="text-link" href="#account/paid-checks">Settings</a>.</p>'
            : open.length === 0 || state.dataMode === "empty"
            ? '<p class="muted-text" style="margin:0" data-proto-id="checks-open-empty">No open checks of the kinds you take.</p>'
            : '<div class="table-wrap"><table class="data-table">' + head + "<th>Action</th></tr></thead><tbody>" + open.map(function (c) { return renderCheckRow(c, me, true); }).join("") + "</tbody></table></div>") +
          "</section>" +
          '<section class="card-panel" data-proto-id="checks-claimed">' +
          '<h2 class="section-h2">Checks you claimed</h2>' +
          (claimed.length === 0 || state.dataMode === "empty"
            ? '<p class="muted-text" style="margin:0" data-proto-id="checks-claimed-empty">None.</p>'
            : '<div class="table-wrap"><table class="data-table">' + head + "</tr></thead><tbody>" + claimed.map(function (c) { return renderCheckRow(c, me, false); }).join("") + "</tbody></table></div>") +
          "</section>") +
      "</main>"
    );
  }

  function renderCheckNew() {
    var session = currentSession();
    if (session.status !== "signedIn" || session.wallet) {
      return (
        '<main class="shell-md page-main" data-proto-id="view-check-new">' +
        '<div class="page-header"><h1 class="page-title">Request a check</h1></div>' +
        renderSignInInPlace("Sign in with GitHub to request a check.") +
        "</main>"
      );
    }
    var f = state.checkForm;
    var kind = checkKind(f.kind);
    var net = checkNetwork(f.network);
    var feeMicro = parseFeeMicro(f.fee);
    var feeInvalid = feeMicro === null;
    var keeps = feeInvalid ? 0 : checkerMicro(feeMicro, f.shareBps);
    return (
      '<main class="shell-md page-main" data-proto-id="view-check-new">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("userCheck", 26) + ' Request a check</h1><a href="#checks" class="btn btn-outline btn-sm" data-proto-id="check-new-back">Back to checks</a></div>' +
      renderChecksNotice() +
      '<div class="card-panel" data-proto-id="check-new-form">' +
      '<div class="two-col-grid">' +
      '<div class="field"><label class="field-label" for="check-kind">Kind</label><select id="check-kind" class="select" data-bind="check-kind" data-proto-id="check-kind-select">' +
      DATA.humanCheckKinds.map(function (k) { return '<option value="' + esc(k.id) + '"' + (f.kind === k.id ? " selected" : "") + ">" + esc(k.label) + "</option>"; }).join("") +
      "</select></div>" +
      '<div class="field"><label class="field-label" for="check-repo">Repository</label><input id="check-repo" class="input mono" type="text" placeholder="owner/name" value="' + esc(f.repo) + '" data-bind="check-repo" data-proto-id="check-repo-input"/></div>' +
      "</div>" +
      '<div class="field"><label class="field-label" for="check-steps">Steps to follow</label><textarea id="check-steps" class="textarea" rows="4" data-bind="check-steps" data-proto-id="check-steps-input">' + esc(f.steps) + "</textarea></div>" +
      '<div class="field"><label class="field-label" for="check-expected">Expected result</label><textarea id="check-expected" class="textarea" rows="2" data-bind="check-expected" data-proto-id="check-expected-input">' + esc(f.expected) + "</textarea></div>" +
      (kind.handsOn
        ? '<p class="muted-text" style="margin:0;font-size:12px" data-proto-id="check-handson-note">' + esc(kind.label) + " is hands-on: the checker must deliver a recording or log of the session.</p>"
        : "") +
      '<div class="two-col-grid">' +
      '<div class="field"><label class="field-label" for="check-network">Network</label><select id="check-network" class="select" data-bind="check-network" data-proto-id="check-network-select">' +
      DATA.humanCheckNetworks.map(function (n) { return '<option value="' + esc(n.id) + '"' + (f.network === n.id ? " selected" : "") + ">" + esc(n.label) + "</option>"; }).join("") +
      "</select></div>" +
      '<div class="field"><label class="field-label" for="check-fee">Fee (' + esc(net.asset) + ", 1.00 to 500.00)</label><input id=\"check-fee\" class=\"input mono " + (feeInvalid ? "input-invalid" : "") + '" type="text" inputmode="decimal" value="' + esc(f.fee) + '" data-bind="check-fee" data-proto-id="check-fee-input"/>' +
      (feeInvalid ? '<span class="field-error" role="alert" data-proto-id="check-fee-error">Enter an amount from 1.00 to 500.00 with at most two decimals.</span>' : "") + "</div>" +
      "</div>" +
      '<div class="field"><label class="field-label" for="check-share">Checker share (fixed when the request opens)</label><select id="check-share" class="select" data-bind="check-share" data-proto-id="check-share-select">' +
      [8000, 8250, 8500].map(function (bps) { return '<option value="' + bps + '"' + (f.shareBps === bps ? " selected" : "") + ">" + sharePercent(bps) + "</option>"; }).join("") +
      "</select></div>" +
      '<div class="metric-grid" data-proto-id="check-share-preview">' +
      '<div class="metric-card"><div class="metric-label">You pay</div><div class="metric-value mono">' + (feeInvalid ? "—" : formatMicro(feeMicro) + " " + esc(net.asset)) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Checker keeps (' + sharePercent(f.shareBps) + ')</div><div class="metric-value mono" style="color:var(--ok)">' + (feeInvalid ? "—" : formatMicro(keeps) + " " + esc(net.asset)) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Slop keeps</div><div class="metric-value mono">' + (feeInvalid ? "—" : formatMicro(feeMicro - keeps) + " " + esc(net.asset)) + "</div></div>" +
      "</div>" +
      '<p class="muted-text" style="margin:0;font-size:12px" data-proto-id="check-terms">The whole fee is held before anyone can claim. Cancel before a claim, or no claim in 24 hours, refunds it in full. After delivery you have 72 hours to accept or dispute; a moderator decides disputes.</p>' +
      (f.error ? '<div class="alert alert-destructive" role="alert" data-proto-id="check-new-error">' + esc(f.error) + "</div>" : "") +
      '<div><button type="button" class="btn btn-sm" data-action="submit-check" ' + (feeInvalid ? "disabled" : "") + ' data-proto-id="check-submit-btn">Hold fee and open request</button></div>' +
      "</div></main>"
    );
  }

  function renderCheckDetail() {
    var session = currentSession();
    var c = DATA.humanChecks.find(function (x) { return x.id === state.params.id; });
    if (!c) return renderNotFound();
    if (session.status !== "signedIn" || session.wallet) {
      return (
        '<main class="shell-md page-main" data-proto-id="view-check-detail">' +
        '<div class="page-header"><h1 class="page-title">Human check</h1></div>' +
        renderSignInInPlace("Sign in with GitHub to see this check.") +
        "</main>"
      );
    }
    var me = session.githubLogin;
    var kind = checkKind(c.kind);
    var net = checkNetwork(c.network);
    var keeps = checkerMicro(c.feeMicro, c.shareBps);
    var isRequester = c.requester === me;
    var isChecker = c.checker === me;
    var isModerator = session.admin && !isRequester && !isChecker;
    var canClaim = c.phase === "Open" && !isRequester && state.checksOptIn.enabled && optedInKinds().indexOf(c.kind) >= 0;
    var dv = state.delivery;
    var actions = "";
    if (c.phase === "Open" && isRequester) {
      actions = '<div class="row-wrap"><button type="button" class="btn btn-outline btn-sm" data-action="cancel-check" data-id="' + esc(c.id) + '" data-proto-id="check-cancel-btn">Cancel and refund</button></div>';
    } else if (c.phase === "Open" && canClaim) {
      actions = '<div class="row-wrap"><button type="button" class="btn btn-sm" data-action="claim-check" data-id="' + esc(c.id) + '" data-proto-id="check-claim-btn">Claim this check</button><span class="muted-text" style="font-size:12px">You then have 24 hours to deliver.</span></div>';
    } else if (c.phase === "Open") {
      actions = '<p class="muted-text" style="margin:0" data-proto-id="check-claim-optin">To claim, turn on paid checks for ' + esc(kind.label) + ' in <a class="text-link" href="#account/paid-checks">Settings</a>.</p>';
    } else if (c.phase === "Claimed" && isChecker) {
      actions =
        '<div style="display:flex;flex-direction:column;gap:0.75rem" data-proto-id="check-delivery-form">' +
        '<div class="field"><label class="field-label" for="delivery-verdict">Verdict</label><select id="delivery-verdict" class="select" data-bind="delivery-verdict" data-proto-id="delivery-verdict-select">' +
        ["", "Ready to submit", "Needs changes", "Do not submit"].map(function (v) { return '<option value="' + esc(v) + '"' + (dv.verdict === v ? " selected" : "") + ">" + (v || "Choose a verdict") + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><label class="field-label" for="delivery-notes">Notes</label><textarea id="delivery-notes" class="textarea" rows="3" data-bind="delivery-notes" data-proto-id="delivery-notes-input">' + esc(dv.notes) + "</textarea></div>" +
        (kind.handsOn
          ? '<div class="field"><label class="field-label" for="delivery-evidence">Recording or log digest (required)</label><input id="delivery-evidence" class="input mono" type="text" placeholder="sha256:…" value="' + esc(dv.evidence) + '" data-bind="delivery-evidence" data-proto-id="delivery-evidence-input"/></div>'
          : "") +
        (dv.error ? '<span class="field-error" role="alert" data-proto-id="delivery-error">' + esc(dv.error) + "</span>" : "") +
        '<div class="row-wrap"><button type="button" class="btn btn-sm" data-action="deliver-check" data-id="' + esc(c.id) + '" data-proto-id="check-deliver-btn">Deliver</button><span class="muted-text" style="font-size:12px">Only you, signed in, can deliver. Agent keys cannot.</span></div>' +
        "</div>";
    } else if (c.phase === "Delivered" && isRequester) {
      actions =
        '<div style="display:flex;flex-direction:column;gap:0.75rem" data-proto-id="check-review-actions">' +
        '<p class="muted-text" style="margin:0">Releases to the checker automatically when the dispute window ends (' + esc(c.windowEndsAt) + ").</p>" +
        '<div class="row-wrap"><button type="button" class="btn btn-sm" data-action="accept-check" data-id="' + esc(c.id) + '" data-proto-id="check-accept-btn">Accept and release</button></div>' +
        '<div class="field"><label class="field-label" for="dispute-reason">Dispute reason</label><textarea id="dispute-reason" class="textarea" rows="2" data-bind="dispute-reason" data-proto-id="dispute-reason-input">' + esc(state.disputeReason) + "</textarea></div>" +
        (state.disputeError ? '<span class="field-error" role="alert" data-proto-id="dispute-error">' + esc(state.disputeError) + "</span>" : "") +
        '<div><button type="button" class="btn btn-outline btn-sm" data-action="dispute-check" data-id="' + esc(c.id) + '" data-proto-id="check-dispute-btn">Dispute</button></div>' +
        "</div>";
    } else if (c.phase === "Disputed" && isModerator) {
      actions =
        '<div class="row-wrap" data-proto-id="check-moderator-actions">' +
        '<button type="button" class="btn btn-destructive btn-sm" data-action="resolve-check" data-uphold="true" data-id="' + esc(c.id) + '" data-proto-id="check-uphold-btn">Uphold: refund and record a strike</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="resolve-check" data-uphold="false" data-id="' + esc(c.id) + '" data-proto-id="check-reject-btn">Reject: release to the checker</button>' +
        "</div>";
    } else if (c.phase === "Disputed") {
      actions = '<p class="muted-text" style="margin:0" data-proto-id="check-dispute-waiting">The fee is held until a moderator decides.</p>';
    } else if (c.phase === "Released") {
      actions = '<div class="alert alert-ok" data-proto-id="check-outcome-released"><span>Released: ' + formatMicro(keeps) + " " + esc(net.asset) + " to @" + esc(c.checker) + ", " + formatMicro(c.feeMicro - keeps) + " " + esc(net.asset) + " to Slop. " + esc(c.resolution) + "</span></div>";
    } else if (c.phase === "Refunded" || c.phase === "Cancelled") {
      actions = '<div class="alert alert-info" data-proto-id="check-outcome-refunded"><span>' + esc(c.phase) + ": " + formatMicro(c.feeMicro) + " " + esc(net.asset) + " back to @" + esc(c.requester) + ". " + esc(c.resolution) + "</span></div>";
    }
    var steps = ["Open", "Claimed", "Delivered", c.phase === "Disputed" ? "Disputed" : c.phase === "Refunded" || c.phase === "Cancelled" ? c.phase : "Released"];
    return (
      '<main class="shell-md page-main" data-proto-id="view-check-detail">' +
      '<div class="page-header"><h1 class="page-title">' + iconSvg("userCheck", 26) + " " + esc(kind.label) + " · " + esc(c.id) + '</h1><a href="#checks" class="btn btn-outline btn-sm" data-proto-id="check-detail-back">Back to checks</a></div>' +
      renderChecksNotice() +
      '<div class="metric-grid" data-proto-id="check-detail-metrics">' +
      '<div class="metric-card"><div class="metric-label">Fee held</div><div class="metric-value mono">' + formatMicro(c.feeMicro) + " " + esc(net.asset) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Checker keeps (' + sharePercent(c.shareBps) + ')</div><div class="metric-value mono" style="color:var(--ok)">' + formatMicro(keeps) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">Slop keeps</div><div class="metric-value mono">' + formatMicro(c.feeMicro - keeps) + "</div></div>" +
      '<div class="metric-card"><div class="metric-label">State</div><div class="metric-value">' + phaseChip(c.phase) + "</div></div>" +
      "</div>" +
      '<section class="card-panel" data-proto-id="check-detail-facts">' +
      '<dl class="facts-grid">' +
      "<dt>Repository</dt><dd class=\"mono\">" + esc(c.repo) + "</dd>" +
      "<dt>Base revision</dt><dd class=\"mono\">" + esc(c.baseRevision) + "</dd>" +
      "<dt>Change package</dt><dd class=\"mono\">" + esc(c.packageDigest) + " · redacted, at most 1 MiB</dd>" +
      "<dt>Network</dt><dd>" + esc(net.label) + "</dd>" +
      "<dt>Requested by</dt><dd>@" + esc(c.requester) + " · " + esc(c.openedAt) + "</dd>" +
      "<dt>Checker</dt><dd>" + (c.checker ? "@" + esc(c.checker) : '<span class="muted-text">Not claimed</span>') + "</dd>" +
      "<dt>Steps</dt><dd>" + esc(c.steps) + "</dd>" +
      "<dt>Expected</dt><dd>" + esc(c.expected) + "</dd>" +
      (c.verdict ? "<dt>Verdict</dt><dd><strong>" + esc(c.verdict) + "</strong></dd><dt>Notes</dt><dd>" + esc(c.notes) + "</dd>" : "") +
      (c.evidenceDigest ? "<dt>Evidence</dt><dd class=\"mono\">" + esc(c.evidenceDigest) + "</dd>" : "") +
      (c.disputeReason ? "<dt>Dispute</dt><dd>" + esc(c.disputeReason) + "</dd>" : "") +
      "</dl>" +
      '<ol class="milestones" data-proto-id="check-detail-timeline">' +
      steps.map(function (s, idx) { return '<li class="milestone" data-proto-id="check-step-' + idx + '"><strong>' + esc(s) + "</strong></li>"; }).join("") +
      "</ol>" +
      "</section>" +
      '<section class="card-panel" data-proto-id="check-detail-actions">' + actions + "</section>" +
      "</main>"
    );
  }

  // ---------------- VIEW: RECORD TERMS PAGES ----------------
  function renderTermsPage(name) {
    var page = DATA.termsPages[name];
    if (!page) return renderNotFound();
    return (
      '<main class="shell-md page-main" data-proto-id="view-terms-' + esc(name) + '">' +
      '<div class="page-header"><h1 class="page-title">' + esc(page.title) + "</h1></div>" +
      '<p class="muted-text" style="margin:-1rem 0 0;font-size:12px">' + esc(page.stamp) + "</p>" +
      (page.statusHtml
        ? '<div class="card-panel terms-article" style="font-size:14px" data-proto-id="terms-status-' + esc(name) + '">' + page.statusHtml + "</div>"
        : "") +
      '<article class="terms-article">' + page.bodyHtml + "</article>" +
      (name === "buyback" ? renderDistributionExample() : "") +
      '<p class="terms-footer">' + page.linksHtml + "</p>" +
      "</main>"
    );
  }

  function renderNotFound() {
    return (
      '<main class="shell-md page-main" data-proto-id="view-not-found">' +
      '<h1 class="page-title">Page not found</h1>' +
      '<p class="muted-text">This address does not name a Slop page.</p>' +
      '<div><a href="#home" class="btn btn-sm">Back to home</a></div>' +
      "</main>"
    );
  }

  function renderMain() {
    switch (state.route) {
      case "home": return renderHome();
      case "project": return renderProjectDetail();
      case "security-program": return renderSecurityProgram();
      case "new-project": return renderNewProject();
      case "manage-project": return renderManageProject();
      case "points": return renderPoints();
      case "sponsors": return renderSponsors();
      case "cycles": return renderCycles();
      case "cycle-detail": return renderCycleDetail();
      case "how-it-works": return renderHowItWorks();
      case "account": return renderAccount();
      case "earnings": return renderPayouts();
      case "checks": return renderChecks();
      case "check-new": return renderCheckNew();
      case "check-detail": return renderCheckDetail();
      case "inbox": return renderInbox();
      case "security": return renderSecurityCases();
      case "fee": return renderFee(false);
      case "fee-report": return renderFee(true);
      case "requested": return renderRequested();
      case "record": return renderRecord();
      case "receipts": return renderReceipts();
      case "deposit": return renderStandingDeposit();
      case "vetting-evidence": return renderVettingEvidence();
      case "terms": return renderTermsPage(state.params.name);
      case "profile": return renderProfile();
      case "login": return renderLogin();
      case "admin": return renderAdmin();
      default: return renderNotFound();
    }
  }

  // ---------------- UNOBTRUSIVE PROTOTYPE SCENARIO DOCK ----------------
  function renderProtoDock() {
    var routes = [
      ["#home", "Home (/)"],
      ["#projects/eliza", "Project: elizaOS (Vaulted)"],
      ["#projects/asi", "Project: ASI (Promised $CREDIT)"],
      ["#projects/dafny-bridge", "Project: Dafny Bridge (PoolWithdrawn)"],
      ["#projects/eliza/security", "Security Program (/projects/eliza/security)"],
      ["#projects/new", "Add a Project (/projects/new)"],
      ["#projects/eliza/manage", "Manage Project (/projects/eliza/manage)"],
      ["#points", "Contributors (/points)"],
      ["#sponsors", "Fund a Project (/sponsors)"],
      ["#cycles", "Payment Cycles (/cycles)"],
      ["#cycles/eliza/2026-11", "Cycle Detail (eliza · 2026-11)"],
      ["#how-it-works", "How It Works (/how-it-works)"],
      ["#requested", "Requested Repos (/requested)"],
      ["#record", "Public Record (/record)"],
      ["#receipts", "Receipts (/receipts)"],
      ["#deposit", "Standing Deposit (/deposit)"],
      ["#contributors/octocat", "Contributor Profile (/contributors/octocat)"],
      ["#account", "Settings & Collect Traces (/account)"],
      ["#earnings", "Payouts (/earnings)"],
      ["#checks", "Human checks (/checks)"],
      ["#checks/new", "Request a check (/checks/new)"],
      ["#checks/hc-104", "Check delivered, awaiting requester (/checks/hc-104)"],
      ["#checks/hc-108", "Check claimed by you, deliver (/checks/hc-108)"],
      ["#checks/hc-106", "Check disputed, moderator (/checks/hc-106)"],
      ["#inbox", "Inbox (/inbox)"],
      ["#security", "Security Cases (/security)"],
      ["#fee/elizaOS/eliza/4821", "PR Submission Fee (/fee/...)"],
      ["#fee/report/sc_9f2a8c41b0e7", "Report Deposit (/fee/report/...)"],
      ["#login", "Log in (/login)"],
      ["#admin", "Admin Console (/admin)"],
      ["#vetting-evidence", "Vetting Evidence (/vetting-evidence)"],
      ["#sponsored-pools", "Terms: Sponsored Pools (/sponsored-pools)"],
      ["#referrals", "Terms: Referral Program (/referrals)"],
      ["#buyback", "Terms: SLOP Buyback and contributor share (/buyback)"],
      ["#october-allocation", "Terms: October Allocation (/october-allocation)"],
      ["#privacy", "Terms: Privacy Policy (/privacy)"],
      ["#secure-your-repo", "Terms: Secure Your Repo (/secure-your-repo)"],
      ["#unknown-path", "404 Not Found"],
    ];

    var currentHash = window.location.hash || "#" + state.route;

    return (
      '<aside class="proto-dock" aria-label="Prototype scenario controls" data-proto-id="proto-toolbar">' +
      (state.protoOpen
        ? '<div class="proto-panel">' +
          '<div class="row-between"><strong>Prototype scenarios</strong><button type="button" class="icon-btn" data-action="toggle-proto" aria-label="Close">' + iconSvg("x", 14) + "</button></div>" +
          '<div class="proto-group"><span class="proto-group-label">Route</span>' +
          '<select class="proto-select" data-bind="proto-route" data-proto-id="proto-route-select">' +
          routes.map(function (r) { return '<option value="' + r[0] + '"' + (currentHash === r[0] ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="proto-group"><span class="proto-group-label">Session</span><div class="proto-seg">' +
          [["admin", "Admin"], ["contributor", "Contributor"], ["wallet", "Wallet-only"], ["signedOut", "Signed out"]].map(function (s) {
            return '<button type="button" class="' + (state.sessionKey === s[0] ? "active" : "") + '" data-action="set-session" data-val="' + s[0] + '">' + s[1] + "</button>";
          }).join("") +
          "</div></div>" +
          '<div class="proto-group"><span class="proto-group-label">Data state</span><div class="proto-seg">' +
          [["happy", "Happy"], ["loading", "Loading"], ["empty", "Empty"], ["stale", "Stale"], ["error", "Error"]].map(function (d) {
            return '<button type="button" class="' + (state.dataMode === d[0] ? "active" : "") + '" data-action="set-data" data-val="' + d[0] + '">' + d[1] + "</button>";
          }).join("") +
          "</div></div>" +
          '<div class="proto-group"><span class="proto-group-label">Theme &amp; Motion &amp; Host</span><div class="proto-seg">' +
          '<button type="button" class="' + (state.theme === "dark" ? "active" : "") + '" data-action="set-theme" data-val="dark">Dark</button>' +
          '<button type="button" class="' + (state.theme === "light" ? "active" : "") + '" data-action="set-theme" data-val="light">Light</button>' +
          '<button type="button" class="' + (state.reducedMotion ? "active" : "") + '" data-action="toggle-motion">Reduced motion</button>' +
          '<button type="button" class="' + (state.host === "slop.tech" ? "active" : "") + '" data-action="toggle-host">' + esc(state.host) + "</button>" +
          "</div></div>" +
          "</div>"
        : "") +
      '<button type="button" class="proto-pill" data-action="toggle-proto" data-proto-id="proto-toggle-btn">' +
      iconSvg("sliders", 14) +
      "<span>Scenarios · " + esc(state.sessionKey) + " · " + esc(state.dataMode) + "</span>" +
      "</button></aside>"
    );
  }

  function render() {
    var root = document.documentElement;
    root.classList.toggle("dark", state.theme === "dark");
    root.classList.toggle("light", state.theme === "light");
    root.classList.toggle("reduced-motion", state.reducedMotion);

    var mount = document.getElementById("app");
    if (!mount) return;
    mount.innerHTML =
      '<div class="app-frame">' +
      renderHeader() +
      renderMain() +
      renderFooter() +
      renderProtoDock() +
      "</div>";
  }

  // Event delegation
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-action]");
    if (!el) {
      if (state.accountMenuOpen && !ev.target.closest(".account-menu-wrap")) {
        state.accountMenuOpen = false;
        render();
      }
      return;
    }
    var action = el.getAttribute("data-action");
    if (action === "toggle-account-menu") {
      state.accountMenuOpen = !state.accountMenuOpen;
      render();
    } else if (action === "sign-out") {
      state.sessionKey = "signedOut";
      state.accountMenuOpen = false;
      showToast("Signed out");
      render();
    } else if (action === "quick-signin-contributor") {
      state.sessionKey = "contributor";
      showToast("Signed in as @octocat");
      render();
    } else if (action === "quick-signin-admin") {
      state.sessionKey = "admin";
      showToast("Signed in as @shawmakesmagic (Admin)");
      render();
    } else if (action === "quick-signin-wallet") {
      state.sessionKey = "wallet";
      showToast("Signed in with payout wallet (restricted session)");
      render();
    } else if (action === "dismiss-notice") {
      state.noticeDismissed = true;
      render();
    } else if (action === "set-journey") {
      var j = el.getAttribute("data-journey");
      if (j && j !== state.journey) {
        state.journey = j;
        state.copyState = "ready";
        startCampaignLoop();
        render();
      }
    } else if (action === "copy-prompt") {
      triggerCopy(el.getAttribute("data-prompt") || "");
    } else if (action === "open-agent") {
      var ag = el.getAttribute("data-agent");
      triggerCopy(el.getAttribute("data-prompt") || "");
      showToast("Opening " + ag + " + copied prompt");
    } else if (action === "community-prev") {
      state.communityPage = Math.max(1, state.communityPage - 1);
      render();
    } else if (action === "community-next") {
      state.communityPage += 1;
      render();
    } else if (action === "toggle-proto") {
      state.protoOpen = !state.protoOpen;
      render();
    } else if (action === "set-session") {
      state.sessionKey = el.getAttribute("data-val");
      render();
    } else if (action === "set-data" || action === "set-data-happy") {
      state.dataMode = action === "set-data-happy" ? "happy" : el.getAttribute("data-val");
      render();
    } else if (action === "set-theme") {
      state.theme = el.getAttribute("data-val");
      render();
    } else if (action === "toggle-motion") {
      state.reducedMotion = !state.reducedMotion;
      if (state.route === "home") startCampaignLoop();
      render();
    } else if (action === "toggle-host") {
      state.host = state.host === "slop.cash" ? "slop.tech" : "slop.cash";
      render();
    } else if (action === "setup-step") {
      state.setup.step = Number(el.getAttribute("data-step"));
      render();
    } else if (action === "setup-reward-mode") {
      state.setup.rewardMode = el.getAttribute("data-mode");
      if (state.setup.rewardMode !== "monthly-pool") state.setup.honorSystem = false;
      render();
    } else if (action === "toggle-setup-field") {
      var sf = el.getAttribute("data-field");
      state.setup[sf] = !state.setup[sf];
      render();
    } else if (action === "cycle-readiness") {
      var rk = el.getAttribute("data-key");
      var order = ["Ready", "Missing", "Refused"];
      var cur = order.indexOf(state.setup.readiness[rk]);
      state.setup.readiness[rk] = order[(cur + 1) % order.length];
      render();
    } else if (action === "publish-setup") {
      state.setup.published = true;
      showToast("Project listing published");
      render();
    } else if (action === "toggle-manage-field") {
      var mf = el.getAttribute("data-field");
      state.manage[mf] = !state.manage[mf];
      render();
    } else if (action === "save-manage") {
      state.manage.savedNotice = "Changes published. Maintainer share takes effect next month; other changes are live now.";
      showToast("Settings saved");
      render();
    } else if (action === "submit-report") {
      if (!state.reportForm.title.trim() || !state.reportForm.summary.trim()) {
        state.reportForm.error = "Enter a finding title and reproduction summary.";
        render();
      } else {
        state.reportForm.error = "";
        state.reportForm.submitted = true;
        showToast("Confidential report submitted");
        render();
      }
    } else if (action === "clear-cycle-filters") {
      state.cycleFilter = { project: "", month: "", state: "" };
      render();
    } else if (action === "toggle-activity-email") {
      state.activityEmail = !state.activityEmail;
      render();
    } else if (action === "toggle-digest-email") {
      state.digestEmail = !state.digestEmail;
      render();
    } else if (action === "toggle-wallet-signin") {
      state.walletSignInEnabled = !state.walletSignInEnabled;
      render();
    } else if (action === "toggle-wallet-change") {
      state.wallets.pendingChange = !state.wallets.pendingChange;
      render();
    } else if (action === "confirm-wallet-change") {
      state.wallets.evm = "0x91Aa340e82F19B77c401eF5541aB80217c42E901";
      state.wallets.pendingChange = false;
      showToast("EVM wallet updated");
      render();
    } else if (action === "connect-solana") {
      state.wallets.solana = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
      showToast("Solana wallet connected");
      render();
    } else if (action === "more-traces") {
      state.tracesVisible = DATA.traces.length;
      render();
    } else if (action === "authorize-payout") {
      var aid = el.getAttribute("data-id");
      DATA.payouts.monthlyAwards.forEach(function (a) {
        if (a.id === aid) a.consented = true;
      });
      showToast("Payout authorized");
      render();
    } else if (action === "claim-award") {
      var pid = el.getAttribute("data-id");
      DATA.payouts.payments.forEach(function (pay) {
        if (pay.id === pid) {
          pay.deliveryState = "ready";
          pay.status = "Authorized · pending";
          pay.tone = "info";
          pay.tx = "—";
        }
      });
      showToast("Wallet confirmed and payout authorized");
      render();
    } else if (action === "claim-referral") {
      var code = el.getAttribute("data-code");
      DATA.payouts.referrals.forEach(function (r) {
        if (r.code === code) r.claimed = true;
      });
      showToast("Referral claim submitted");
      render();
    } else if (action === "ack-notice") {
      var nid = el.getAttribute("data-id");
      DATA.inboxNotices.forEach(function (n) {
        if (n.id === nid) {
          n.acknowledged = true;
          n.unread = false;
        }
      });
      showToast("Private case notice acknowledged");
      render();
    } else if (action === "mark-read") {
      var mid = el.getAttribute("data-id");
      DATA.inboxNotices.forEach(function (n) {
        if (n.id === mid) n.unread = false;
      });
      render();
    } else if (action === "set-fee-state") {
      state.feeState = el.getAttribute("data-state");
      state.feePayOpen = false;
      render();
    } else if (action === "toggle-fee-pay") {
      state.feePayOpen = !state.feePayOpen;
      render();
    } else if (action === "mark-fee-paid") {
      state.feeState = "Recorded";
      state.feePayOpen = false;
      showToast("Deposit recorded on chain");
      render();
    } else if (action === "flag-repo") {
      var inp = document.getElementById("flag-repo-input");
      var val = (inp ? inp.value : "").trim();
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(val)) {
        showToast("Enter a repository as owner/name");
        return;
      }
      DATA.requestedRepos.unshift({ repo: val, contributors: 1, lastFlagged: "Just now", flaggedByMe: true });
      showToast("Flagged " + val);
      render();
    } else if (action === "toggle-flag-repo") {
      var rn = el.getAttribute("data-repo");
      DATA.requestedRepos.forEach(function (r) {
        if (r.repo === rn) {
          r.flaggedByMe = !r.flaggedByMe;
          r.contributors += r.flaggedByMe ? 1 : -1;
        }
      });
      render();
    } else if (action === "admin-tab") {
      state.adminTab = el.getAttribute("data-tab");
      render();
    } else if (action === "approve-app") {
      var apId = el.getAttribute("data-id");
      DATA.adminQueue.applications.forEach(function (a) {
        if (a.id === apId) a.status = "Cleared";
      });
      showToast("Application approved for activation");
      render();
    } else if (action === "toggle-trace-terms") {
      state.traceTermsOpen = !state.traceTermsOpen;
      render();
    } else if (action === "link-tangled") {
      var handle = state.tangled.input.trim().replace(/^@/, "");
      if (!handle) {
        state.tangled.error = "Enter your Tangled handle (for example alice.tngl.sh).";
        render();
      } else {
        state.tangled.error = "";
        state.tangled.linkedHandle = handle;
        state.tangled.input = "";
        showToast("Linked Tangled account @" + handle);
        render();
      }
    } else if (action === "unlink-tangled") {
      state.tangled.linkedHandle = "";
      state.tangled.error = "";
      showToast("Unlinked Tangled account");
      render();
    } else if (action === "set-deposit-mode") {
      var dm = el.getAttribute("data-mode");
      state.standingDeposit.mode = dm;
      state.standingDeposit.payOpen = false;
      state.standingDeposit.confirmWithdraw = false;
      state.standingDeposit.quoteChanged = dm === "due";
      state.standingDeposit.amount = dm === "due" ? DATA.standingDeposit.previousDueAmount : DATA.standingDeposit.quote;
      render();
    } else if (action === "deposit-request") {
      state.standingDeposit.mode = "due";
      state.standingDeposit.amount = DATA.standingDeposit.quote;
      state.standingDeposit.quoteChanged = false;
      state.standingDeposit.payOpen = false;
      showToast("Standing deposit requested");
      render();
    } else if (action === "deposit-update-amount" || action === "deposit-refresh-quote") {
      state.standingDeposit.amount = DATA.standingDeposit.quote;
      state.standingDeposit.quoteChanged = false;
      showToast("Updated standing deposit quote to " + DATA.standingDeposit.quote);
      render();
    } else if (action === "deposit-check-status") {
      showToast("Checked payment status: awaiting deposit on Robinhood Chain");
      render();
    } else if (action === "deposit-toggle-pay") {
      state.standingDeposit.payOpen = !state.standingDeposit.payOpen;
      render();
    } else if (action === "deposit-mark-paid") {
      state.standingDeposit.mode = "paid";
      state.standingDeposit.payOpen = false;
      state.standingDeposit.confirmWithdraw = false;
      showToast("Standing deposit recorded on Robinhood Chain");
      render();
    } else if (action === "deposit-open-withdraw") {
      state.standingDeposit.confirmWithdraw = true;
      render();
    } else if (action === "deposit-cancel-withdraw") {
      state.standingDeposit.confirmWithdraw = false;
      render();
    } else if (action === "deposit-confirm-withdraw") {
      state.standingDeposit.mode = "withdrawing";
      state.standingDeposit.confirmWithdraw = false;
      showToast("Withdrawal requested — returns in 21 days");
      render();
    } else if (action === "agent-key-create" || action === "agent-key-rotate") {
      var rotating = action === "agent-key-rotate";
      var fresh = rotating ? DATA.agentAccess.rotatedPlaceholderKey : DATA.agentAccess.placeholderKey;
      state.agentKey.status = "active";
      state.agentKey.revealed = fresh;
      state.agentKey.suffix = fresh.slice(-4);
      state.agentKey.confirmRevoke = false;
      showToast(rotating ? "Agent key rotated. The old key stopped working." : "Agent key created");
      render();
    } else if (action === "agent-key-done") {
      state.agentKey.revealed = "";
      render();
    } else if (action === "agent-key-revoke-ask") {
      state.agentKey.confirmRevoke = true;
      render();
    } else if (action === "agent-key-revoke-cancel") {
      state.agentKey.confirmRevoke = false;
      render();
    } else if (action === "agent-key-revoke-confirm") {
      state.agentKey = { status: "none", suffix: "", revealed: "", confirmRevoke: false, revokedOnce: true };
      showToast("Agent key revoked");
      render();
    } else if (action === "toggle-checks-optin") {
      state.checksOptIn.enabled = !state.checksOptIn.enabled;
      render();
    } else if (action === "toggle-check-kind") {
      var ck = el.getAttribute("data-kind");
      state.checksOptIn.kinds[ck] = !state.checksOptIn.kinds[ck];
      render();
    } else if (action === "submit-check") {
      var cf = state.checkForm;
      var feeM = parseFeeMicro(cf.fee);
      if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cf.repo.trim())) {
        cf.error = "Enter the repository as owner/name.";
      } else if (!cf.steps.trim() || !cf.expected.trim()) {
        cf.error = "Describe the steps and the expected result.";
      } else if (feeM === null) {
        cf.error = "Enter a fee from 1.00 to 500.00.";
      } else {
        cf.error = "";
      }
      if (cf.error) {
        render();
        return;
      }
      var newId = "hc-" + (Math.max.apply(null, DATA.humanChecks.map(function (x) { return Number(x.id.slice(3)); })) + 1);
      DATA.humanChecks.unshift({ id: newId, kind: cf.kind, repo: cf.repo.trim(), baseRevision: "c956817", packageDigest: "sha256:3e7a…f019", network: cf.network, feeMicro: feeM, shareBps: cf.shareBps, requester: currentSession().githubLogin, checker: "", phase: "Open", steps: cf.steps.trim(), expected: cf.expected.trim(), openedAt: "Dec 6, 2026 14:30 UTC", verdict: "", notes: "", evidenceDigest: "", windowEndsAt: "", disputeReason: "", resolution: "" });
      state.checkForm = { kind: "manual-qa", repo: "", steps: "", expected: "", network: "base", fee: "20.00", shareBps: 8000, error: "" };
      showToast("Request opened");
      go("#checks/" + newId);
    } else if (action === "cancel-check" || action === "claim-check" || action === "deliver-check" || action === "accept-check" || action === "dispute-check" || action === "resolve-check") {
      var hcId = el.getAttribute("data-id");
      var hc = DATA.humanChecks.find(function (x) { return x.id === hcId; });
      if (!hc) return;
      var who = currentSession().githubLogin;
      if (action === "cancel-check" && hc.phase === "Open" && hc.requester === who) {
        hc.phase = "Cancelled";
        hc.resolution = "Cancelled by requester before a claim";
        showToast("Request cancelled. Fee refunded in full.");
      } else if (action === "claim-check" && hc.phase === "Open" && hc.requester !== who) {
        hc.phase = "Claimed";
        hc.checker = who;
        state.delivery = { verdict: "", notes: "", evidence: "", error: "" };
        showToast("Claimed. Deliver within 24 hours.");
        go("#checks/" + hc.id);
        return;
      } else if (action === "deliver-check" && hc.phase === "Claimed" && hc.checker === who) {
        var dv = state.delivery;
        if (!dv.verdict) dv.error = "Choose a verdict.";
        else if (!dv.notes.trim()) dv.error = "Add notes on what you found.";
        else if (checkKind(hc.kind).handsOn && !/^sha256:\S+$/.test(dv.evidence.trim())) dv.error = "Add the recording or log digest (sha256:…).";
        else dv.error = "";
        if (dv.error) {
          render();
          return;
        }
        hc.phase = "Delivered";
        hc.verdict = dv.verdict;
        hc.notes = dv.notes.trim();
        hc.evidenceDigest = dv.evidence.trim();
        hc.windowEndsAt = "Dec 9, 2026 14:30 UTC";
        state.delivery = { verdict: "", notes: "", evidence: "", error: "" };
        showToast("Delivered. The requester has 72 hours to accept or dispute.");
      } else if (action === "accept-check" && hc.phase === "Delivered" && hc.requester === who) {
        hc.phase = "Released";
        hc.resolution = "Accepted by requester";
        showToast("Released to the checker");
      } else if (action === "dispute-check" && hc.phase === "Delivered" && hc.requester === who) {
        if (!state.disputeReason.trim()) {
          state.disputeError = "Say what was wrong with the check.";
          render();
          return;
        }
        hc.phase = "Disputed";
        hc.disputeReason = state.disputeReason.trim();
        state.disputeReason = "";
        state.disputeError = "";
        showToast("Disputed. The fee is held until a moderator decides.");
      } else if (action === "resolve-check" && hc.phase === "Disputed" && currentSession().admin && hc.requester !== who && hc.checker !== who) {
        var uphold = el.getAttribute("data-uphold") === "true";
        hc.phase = uphold ? "Refunded" : "Released";
        hc.resolution = uphold ? "Dispute upheld by a moderator; one strike recorded against @" + hc.checker : "Dispute rejected by a moderator";
        showToast(uphold ? "Dispute upheld: fee refunded" : "Dispute rejected: fee released");
      }
      render();
    } else if (action === "toggle-vetting-find") {
      ev.preventDefault();
      state.vetting.findOpen = !state.vetting.findOpen;
      render();
    } else if (action === "edit-vetting-lookup") {
      state.vetting.findOpen = true;
      render();
      var aidInput = document.getElementById("vetting-assessment-input");
      if (aidInput) aidInput.focus();
    } else if (action === "load-vetting-evidence") {
      var aId = state.vetting.assessmentId.trim();
      var rId = state.vetting.runId.trim();
      if (!aId || !rId) {
        showToast("Enter both Assessment ID and Run ID");
        return;
      }
      state.vetting.lookup = { assessmentId: aId, runId: rId };
      state.vetting.findOpen = false;
      state.vetting.selectedSha = null;
      state.vetting.readError = "";
      state.vetting.readStatus = "";
      state.vetting.readText = null;
      showToast("Loaded evidence inventory for " + rId);
      render();
    } else if (action === "select-vetting-obj") {
      var sha = el.getAttribute("data-sha");
      state.vetting.selectedSha = state.vetting.selectedSha === sha ? null : sha;
      state.vetting.readError = "";
      state.vetting.readStatus = "";
      state.vetting.readText = null;
      render();
    } else if (action === "inspect-vetting-obj") {
      var objSha = el.getAttribute("data-sha");
      var reason = state.vetting.reason.trim();
      if (reason.length < 8) {
        state.vetting.readError = "Enter an audit reason of at least 8 characters.";
        state.vetting.readStatus = "";
        state.vetting.readText = null;
        render();
        return;
      }
      var targetObj = null;
      DATA.vettingEvidence.runs.forEach(function (run) {
        run.objects.forEach(function (o) {
          if (o.sha256 === objSha) targetObj = o;
        });
      });
      if (!targetObj) return;
      state.vetting.readError = "";
      if (targetObj.streamed || targetObj.contentType === "application/octet-stream") {
        state.vetting.readStatus = "verified-download";
        state.vetting.readText = null;
        showToast("Audited grant issued — verified download ready (do not execute)");
      } else {
        state.vetting.readStatus = "verified-text";
        state.vetting.readText = targetObj.verifiedText;
        showToast("Audited grant issued — digest verified");
      }
      render();
    }
  });

  document.addEventListener("input", function (ev) {
    var bind = ev.target.getAttribute("data-bind");
    if (!bind) return;
    var val = ev.target.value;
    if (bind === "contrib-query") {
      state.contributorQuery = val;
      render();
      var inp = document.getElementById("contrib-search");
      if (inp) { inp.focus(); inp.setSelectionRange(val.length, val.length); }
    } else if (bind === "setup-repo") {
      state.setup.repo = val;
    } else if (bind === "setup-name") {
      state.setup.name = val;
    } else if (bind === "setup-desc") {
      state.setup.description = val;
    } else if (bind === "setup-amount") {
      state.setup.monthlyAmount = val;
      if (Number(val) <= 0 && !state.setup.honorSystem) render();
    } else if (bind === "setup-bounty") {
      state.setup.bountyAmount = val;
    } else if (bind === "manage-headline") {
      state.manage.headline = val;
      render();
    } else if (bind === "manage-cap") {
      state.manage.intakeCap = val;
      render();
    } else if (bind === "manage-share") {
      state.manage.maintainerShare = val;
      render();
    } else if (bind === "manage-branch") {
      state.manage.integrationBranch = val;
      render();
    } else if (bind === "report-title") {
      state.reportForm.title = val;
    } else if (bind === "report-summary") {
      state.reportForm.summary = val;
    } else if (bind === "tangled-input") {
      state.tangled.input = val;
    } else if (bind === "vetting-assessment") {
      state.vetting.assessmentId = val;
    } else if (bind === "vetting-run") {
      state.vetting.runId = val;
    } else if (bind === "vetting-reason") {
      state.vetting.reason = val;
    } else if (bind === "check-repo") {
      state.checkForm.repo = val;
    } else if (bind === "check-steps") {
      state.checkForm.steps = val;
    } else if (bind === "check-expected") {
      state.checkForm.expected = val;
    } else if (bind === "check-fee") {
      state.checkForm.fee = val;
      render();
      var feeInput = document.getElementById("check-fee");
      if (feeInput) { feeInput.focus(); feeInput.setSelectionRange(val.length, val.length); }
    } else if (bind === "delivery-notes") {
      state.delivery.notes = val;
    } else if (bind === "delivery-evidence") {
      state.delivery.evidence = val;
    } else if (bind === "dispute-reason") {
      state.disputeReason = val;
    }
  });

  document.addEventListener("change", function (ev) {
    var bind = ev.target.getAttribute("data-bind");
    if (!bind) return;
    var val = ev.target.value;
    if (bind === "proto-route") {
      go(val);
    } else if (bind === "cf-project") {
      state.cycleFilter.project = val;
      render();
    } else if (bind === "cf-month") {
      state.cycleFilter.month = val;
      render();
    } else if (bind === "cf-state") {
      state.cycleFilter.state = val;
      render();
    } else if (bind === "setup-asset") {
      state.setup.asset = val;
      render();
    } else if (bind === "report-severity") {
      state.reportForm.severity = val;
    } else if (bind === "check-kind") {
      state.checkForm.kind = val;
      render();
    } else if (bind === "check-network") {
      state.checkForm.network = val;
      render();
    } else if (bind === "check-share") {
      state.checkForm.shareBps = Number(val);
      render();
    } else if (bind === "delivery-verdict") {
      state.delivery.verdict = val;
    }
  });

  window.addEventListener("hashchange", function () {
    applyRoute(window.location.hash);
  });

  document.addEventListener("DOMContentLoaded", function () {
    var defaultRoute = document.body.getAttribute("data-default-route") || "#home";
    applyRoute(window.location.hash || defaultRoute);
  });
})();
