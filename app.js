const BASE_PAINS = [
  "High handle time / slow responses",
  "Too much manual data stitching",
  "Low SDR productivity",
  "Repetitive back-office tasks",
  "Inconsistent customer experience",
  "Slow hiring / interview cycles",
  "Incident / risk investigations are slow",
  "Too many systems, not enough automation"
];

function getUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const obj = {};
  for (const [key, value] of params.entries()) {
    obj[key.toLowerCase()] = value;
  }
  return obj;
}

function formatNumber(n) {
  if (isNaN(n)) return "–";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.round(n));
}

async function loadAgents() {
  try {
    const res = await fetch("agents.json");
    if (!res.ok) throw new Error("Failed to load agents.json");
    const data = await res.json();
    return data;
  } catch (err) {
    console.error(err);
    return [];
  }
}

function initPillsFromList(pains) {
  const container = document.getElementById("pains");
  container.innerHTML = "";
  if (!pains.length) {
    const msg = document.createElement("p");
    msg.className = "pains-empty";
    msg.textContent =
      "We don’t yet have mapped challenges for this exact team and industry. Try another function or just generate the map with defaults.";
    container.appendChild(msg);
    return;
  }
  pains.forEach((pain) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pill";
    btn.setAttribute("data-pain", pain);
    btn.textContent = pain;
    btn.addEventListener("click", () => {
      btn.classList.toggle("active");
    });
    container.appendChild(btn);
  });
}

function getAgentsForExactCombo(agents, industry, func) {
  return agents.filter((agent) => {
    let ok = true;
    if (industry) {
      ok =
        ok &&
        agent.industries &&
        agent.industries.some((ind) => ind.toLowerCase() === industry.toLowerCase());
    }
    if (func) {
      ok =
        ok &&
        agent.functions &&
        agent.functions.some((f) => f.toLowerCase() === func.toLowerCase());
    }
    return ok;
  });
}

function buildDynamicPains(agents, industry, func) {
  if (!industry && !func) return BASE_PAINS;
  const relevant = getAgentsForExactCombo(agents, industry, func);
  const painSet = new Set();
  relevant.forEach((agent) => {
    (agent.pains || []).forEach((p) => painSet.add(p));
  });
  // If we have no agents for this combo, return empty – do NOT show irrelevant pains
  if (!painSet.size) {
    return [];
  }
  return Array.from(painSet);
}

function computeImpact(agents, teamSize, monthlyVolume, hourlyCost) {
  if (!agents.length) {
    return { totalHours: 0, totalCost: 0, scope: "Start with a discovery workshop." };
  }

  const clampedTeam = Math.max(1, teamSize || 1);
  const clampedVolume = Math.max(100, monthlyVolume || 100);

  let totalHours = 0;
  for (const agent of agents) {
    const base = agent.base_hours_saved_per_month || 20;
    const volumeFactor = Math.min(3, clampedVolume / 5000);
    totalHours += base * clampedTeam * volumeFactor;
  }

  const totalCost = totalHours * (hourlyCost || 800);

  let scope = "Start with 1 pilot agent in a single team.";
  if (totalHours > 1500) {
    scope = "Prioritize 2–3 agents, roll out over 1–2 quarters.";
  } else if (totalHours > 600) {
    scope = "Start with 2 agents and expand based on adoption.";
  }

  return { totalHours, totalCost, scope };
}

function filterAgentsWithFallback(agents, industry, func, selectedPains) {
  const byPains = (list) => {
    if (!selectedPains.length) return list;
    const sl = selectedPains.map((p) => p.toLowerCase());
    return list.filter(
      (agent) =>
        agent.pains &&
        agent.pains.some((p) => sl.includes(p.toLowerCase()))
    );
  };

  // 1) strict: industry + function
  let strict = getAgentsForExactCombo(agents, industry, func);
  strict = byPains(strict);
  if (strict.length) {
    return { agents: strict, matchLevel: "Exact match for this team and industry." };
  }

  // 2) fallback: industry only
  if (industry) {
    let byIndustry = agents.filter(
      (agent) =>
        agent.industries &&
        agent.industries.some((ind) => ind.toLowerCase() === industry.toLowerCase())
    );
    byIndustry = byPains(byIndustry);
    if (byIndustry.length) {
      return {
        agents: byIndustry,
        matchLevel: "Closest matches for this industry. Team-specific agents can be tuned on top."
      };
    }
  }

  // 3) fallback: function only
  if (func) {
    let byFunc = agents.filter(
      (agent) =>
        agent.functions &&
        agent.functions.some((f) => f.toLowerCase() === func.toLowerCase())
    );
    byFunc = byPains(byFunc);
    if (byFunc.length) {
      return {
        agents: byFunc,
        matchLevel: "Closest matches for this team across industries."
      };
    }
  }

  return { agents: [], matchLevel: "" };
}

function renderAgents(agents, impact, context, selectedPains, matchLevel) {
  const container = document.getElementById("results");
  const impactBox = document.getElementById("impact-summary");
  const impactHoursEl = document.getElementById("impact-hours");
  const impactCostEl = document.getElementById("impact-cost");
  const impactScopeEl = document.getElementById("impact-scope");
  const cta = document.getElementById("cta");
  const ctaEmail = document.getElementById("cta-email");

  if (!agents.length) {
    container.classList.add("empty-state");
    const combo =
      [context.industry, context.func, selectedPains.join(", ")]
        .filter(Boolean)
        .join(" · ") || "your current filters";
    container.innerHTML =
      "<p>No mapped agents yet for <strong>" +
      combo +
      "</strong>. Use this map as a starting point, or share it with Lyzr to co-design a new blueprint.</p>";
    impactBox.classList.add("hidden");
    cta.classList.add("hidden");
    return;
  }

  container.classList.remove("empty-state");
  container.innerHTML = "";

  if (matchLevel) {
    const info = document.createElement("p");
    info.className = "hint";
    info.textContent = matchLevel;
    container.appendChild(info);
  }

  const selectedLower = selectedPains.map((p) => p.toLowerCase());

  agents.forEach((agent) => {
    const card = document.createElement("article");
    card.className = "agent-card";

    const header = document.createElement("div");
    header.className = "agent-header";

    const titleWrap = document.createElement("div");
    const name = document.createElement("div");
    name.className = "agent-name";
    name.textContent = agent.name;

    const tagline = document.createElement("div");
    tagline.className = "agent-tagline";
    tagline.textContent = agent.summary;

    titleWrap.appendChild(name);
    titleWrap.appendChild(tagline);

    const metaRight = document.createElement("div");
    metaRight.className = "agent-meta";

    const funcPill = document.createElement("span");
    funcPill.className = "meta-pill";
    funcPill.textContent = agent.primary_function || "Multi-function";

    const industryPill = document.createElement("span");
    industryPill.className = "meta-pill";
    industryPill.textContent = agent.primary_industry || "Cross-industry";

    metaRight.appendChild(funcPill);
    metaRight.appendChild(industryPill);

    header.appendChild(titleWrap);
    header.appendChild(metaRight);
    card.appendChild(header);

    // problems
    if (agent.problems && agent.problems.length) {
      const label = document.createElement("div");
      label.className = "agent-section-label";
      label.textContent = "Typical problems it tackles";
      card.appendChild(label);

      const list = document.createElement("ul");
      list.className = "agent-list";
      agent.problems.forEach((p) => {
        const li = document.createElement("li");
        li.textContent = p;
        list.appendChild(li);
      });
      card.appendChild(list);
    }

    const sysLabel = document.createElement("div");
    sysLabel.className = "agent-section-label";
    sysLabel.textContent = "Connects to";
    card.appendChild(sysLabel);

    const systems = document.createElement("div");
    systems.className = "agent-systems";
    systems.textContent = agent.systems ? agent.systems.join(" · ") : "Custom enterprise stack";
    card.appendChild(systems);

    if (agent.pains && agent.pains.length) {
      const painLabel = document.createElement("div");
      painLabel.className = "agent-section-label";
      painLabel.textContent = "Best for teams struggling with";
      card.appendChild(painLabel);

      const pains = document.createElement("div");
      pains.className = "agent-pains";
      pains.textContent = agent.pains.slice(0, 3).join(" · ");
      card.appendChild(pains);
    }

    if (agent.example_flows && agent.example_flows.length) {
      const flowsLabel = document.createElement("div");
      flowsLabel.className = "agent-section-label";
      flowsLabel.textContent = "Example flows";
      card.appendChild(flowsLabel);

      const list = document.createElement("ul");
      list.className = "agent-list";
      agent.example_flows.forEach((flow) => {
        const li = document.createElement("li");
        li.textContent = flow;
        list.appendChild(li);
      });
      card.appendChild(list);
    }

    if (agent.kpis && agent.kpis.length) {
      const kpiLabel = document.createElement("div");
      kpiLabel.className = "agent-section-label";
      kpiLabel.textContent = "What teams usually measure";
      card.appendChild(kpiLabel);

      const list = document.createElement("ul");
      list.className = "agent-list";
      agent.kpis.forEach((k) => {
        const li = document.createElement("li");
        li.textContent = k;
        list.appendChild(li);
      });
      card.appendChild(list);
    }

    if (agent.example_clients && agent.example_clients.length) {
      const meta = document.createElement("div");
      meta.className = "agent-section-label";
      meta.textContent = "Inspired by deployments for";
      card.appendChild(meta);

      const clients = document.createElement("div");
      clients.className = "agent-systems";
      clients.textContent = agent.example_clients.join(", ");
      card.appendChild(clients);
    }

    if (agent.why_lyzr) {
      const why = document.createElement("div");
      why.className = "agent-section-label";
      why.textContent = "Why teams use Lyzr for this";
      card.appendChild(why);

      const whyText = document.createElement("div");
      whyText.className = "agent-systems";
      whyText.textContent = agent.why_lyzr;
      card.appendChild(whyText);
    }

    const agentImpact = document.createElement("div");
    agentImpact.className = "agent-impact";

    const base = agent.base_hours_saved_per_month || 20;
    const perTeamHours = base * Math.max(1, context.teamSize || 1);

    const span1 = document.createElement("span");
    span1.textContent = "Approx " + formatNumber(perTeamHours) + " hours / month saved for this team.";

    const span2 = document.createElement("span");
    span2.textContent = "Start with " + (agent.start_scope || "1–2 workflows and expand.");

    agentImpact.appendChild(span1);
    agentImpact.appendChild(span2);

    if (selectedLower.length && agent.pains && agent.pains.length) {
      const matched = agent.pains.filter((p) => selectedLower.includes(p.toLowerCase()));
      if (matched.length) {
        const span3 = document.createElement("span");
        span3.textContent = "Directly addresses: " + matched.join(", ");
        agentImpact.appendChild(span3);
      }
    }

    card.appendChild(agentImpact);

    container.appendChild(card);
  });

  impactBox.classList.remove("hidden");
  impactHoursEl.textContent = formatNumber(impact.totalHours);
  impactCostEl.textContent = "₹" + formatNumber(impact.totalCost);
  impactScopeEl.textContent = impact.scope;
  cta.classList.remove("hidden");

  const company = context.company || "your team";
  const subject = encodeURIComponent(company + " – AI Agent Opportunity Map");
  const bodyLines = [
    "Hi Lyzr team,",
    "",
    "I'd like to discuss an AI Agent pilot based on this opportunity map.",
    "",
    "Context:",
    "- Company: " + (context.company || "Not specified"),
    "- Industry: " + (context.industry || "Not specified"),
    "- Function: " + (context.func || "Not specified"),
    "- Team size: " + (context.teamSize || "Not specified"),
    "- Monthly workload: " + (context.monthlyVolume || "Not specified"),
    "",
    "Headline estimates:",
    "- Hours saved / month: " + formatNumber(impact.totalHours),
    "- Cost savings / year (rough): ₹" + formatNumber(impact.totalCost),
    "",
    "Looking forward to jamming on this.",
    "",
    "—"
  ];
  const body = encodeURIComponent(bodyLines.join("\n"));
  ctaEmail.href = "mailto:sales@lyzr.ai?subject=" + subject + "&body=" + body;
}

function initPrintButton() {
  const btn = document.getElementById("cta-print");
  if (!btn) return;
  btn.addEventListener("click", () => {
    window.print();
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const params = getUrlParams();

  const companyInput = document.getElementById("company");
  const industrySelect = document.getElementById("industry");
  const functionSelect = document.getElementById("function");

  if (params.company) companyInput.value = params.company;
  if (params.industry) {
    for (const opt of industrySelect.options) {
      if (opt.value.toLowerCase() === params.industry.toLowerCase()) {
        industrySelect.value = opt.value;
        break;
      }
    }
  }
  if (params.function) {
    for (const opt of functionSelect.options) {
      if (opt.value.toLowerCase() === params.function.toLowerCase()) {
        functionSelect.value = opt.value;
        break;
      }
    }
  }

  const pageTitle = document.getElementById("page-title");
  const pageSubtitle = document.getElementById("page-subtitle");
  if (params.company) {
    pageTitle.textContent = params.company + " – AI Agent Opportunity Map";
    pageSubtitle.textContent = "Based on live deployments with similar teams using Lyzr.";
  }

  const agents = await loadAgents();

  // initial pains
  const initialPains = buildDynamicPains(
    agents,
    industrySelect.value || "",
    functionSelect.value || ""
  );
  initPillsFromList(initialPains);

  // update pains when industry / function change
  function refreshPains() {
    const pains = buildDynamicPains(
      agents,
      industrySelect.value || "",
      functionSelect.value || ""
    );
    initPillsFromList(pains);
  }

  industrySelect.addEventListener("change", refreshPains);
  functionSelect.addEventListener("change", refreshPains);

  initPrintButton();

  const generateBtn = document.getElementById("generate");

  generateBtn.addEventListener("click", () => {
    const selectedPills = Array.from(document.querySelectorAll(".pill.active"));
    const selectedPains = selectedPills.map((pill) => pill.getAttribute("data-pain"));

    const company = companyInput.value.trim();
    const industry = industrySelect.value;
    const func = functionSelect.value;
    const teamSize = parseInt(document.getElementById("team-size").value, 10) || 0;
    const monthlyVolume = parseInt(document.getElementById("monthly-volume").value, 10) || 0;
    const yearlyCost = parseInt(document.getElementById("avg-salary").value, 10) || 0;
    const hourlyCost = yearlyCost > 0 ? yearlyCost / (12 * 160) : 0;

    const { agents: filtered, matchLevel } = filterAgentsWithFallback(
      agents,
      industry,
      func,
      selectedPains
    );

    const context = { company, industry, func, teamSize, monthlyVolume };
    const impact = computeImpact(filtered, teamSize, monthlyVolume, hourlyCost);
    renderAgents(filtered, impact, context, selectedPains, matchLevel);
  });
});
