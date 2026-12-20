import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, LogOut, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { isConfigured, supabase } from "./supabase";

const REQUIRED = 5;
const ADMIN_EMAIL = "geaferedf@codev.com";

export default function App() {
  const [page, setPage] = useState("details");
  const [options, setOptions] = useState([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [adminTab, setAdminTab] = useState("results");
  const [resultSort, setResultSort] = useState("highest");
  const [adminResults, setAdminResults] = useState([]);
  const [voters, setVoters] = useState([]);
  const [verifiedCount, setVerifiedCount] = useState(0);
  const [votingOpen, setVotingOpen] = useState(null);
  const [votingBusy, setVotingBusy] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [rowBusy, setRowBusy] = useState("");

  const isAdminEmail = email.trim().toLowerCase() === ADMIN_EMAIL;

  const loadPublicVotingStatus = useCallback(async () => {
    if (!supabase) return;
    const { data, error: statusError } = await supabase
      .from("poll_settings")
      .select("voting_open")
      .eq("id", 1)
      .maybeSingle();
    if (statusError || !data) {
      setVotingOpen(null);
      return;
    }
    setVotingOpen(Boolean(data.voting_open));
  }, []);
  const selectedCount = selected.length;
  const sortedAdminResults = [...adminResults].sort((a, b) => {
    const difference = Number(b.vote_count || 0) - Number(a.vote_count || 0);
    return resultSort === "lowest"
      ? -difference || Number(a.position) - Number(b.position)
      : difference || Number(a.position) - Number(b.position);
  });
  const visibleAdminResults = resultSort === "top5"
    ? sortedAdminResults.slice(0, 5)
    : sortedAdminResults;

  useEffect(() => {
    let active = true;
    async function initialize() {
      if (!isConfigured) {
        if (active) setLoading(false);
        return;
      }
      const { data, error: optionError } = await supabase
        .from("poll_options")
        .select("id,label,position")
        .eq("is_active", true)
        .order("position");
      if (!active) return;
      if (optionError) setError(optionError.message);
      else setOptions(data || []);
      await loadPublicVotingStatus();
      setLoading(false);

      try {
        const response = await fetch("/api/admin/session", { credentials: "same-origin" });
        if (active && response.ok) setPage("admin");
      } catch {
        // The public voting flow remains available when the admin session check is unavailable.
      }
    }
    initialize();
    return () => { active = false; };
  }, [loadPublicVotingStatus]);

  useEffect(() => {
    if (page === "admin" || !isConfigured) return;
    loadPublicVotingStatus();
    const interval = window.setInterval(loadPublicVotingStatus, 10000);
    return () => window.clearInterval(interval);
  }, [page, loadPublicVotingStatus]);

  const loadAdminData = useCallback(async () => {
    setAdminLoading(true);
    setAdminError("");
    try {
      const [resultsResponse, votersResponse, votingResponse] = await Promise.all([
        fetch("/api/admin/results", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/voters", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/admin/voting", { credentials: "same-origin", cache: "no-store" })
      ]);
      if (resultsResponse.status === 401 || votersResponse.status === 401 || votingResponse.status === 401) {
        setPage("details");
        setAdminError("Your admin session has expired. Please sign in again.");
        return;
      }
      const resultsData = await resultsResponse.json();
      const votersData = await votersResponse.json();
      const votingData = await votingResponse.json();
      if (!resultsResponse.ok) throw new Error(resultsData.error || "Could not load poll results.");
      if (!votersResponse.ok) throw new Error(votersData.error || "Could not load voters.");
      if (!votingResponse.ok) throw new Error(votingData.error || "Could not load voting status.");
      setAdminResults(resultsData.results || []);
      setVerifiedCount(resultsData.verifiedVoters || 0);
      setVoters(votersData.voters || []);
      setVotingOpen(Boolean(votingData.voting_open));
    } catch (loadError) {
      setAdminError(loadError.message || "Could not load admin data.");
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    if (page !== "admin") return;
    loadAdminData();
    const interval = window.setInterval(loadAdminData, 15000);
    return () => window.clearInterval(interval);
  }, [page, loadAdminData]);

  async function setVotingLock(nextOpen) {
    setVotingBusy(true);
    setAdminError("");
    try {
      const response = await fetch("/api/admin/voting", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ voting_open: nextOpen })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update voting status.");
      setVotingOpen(Boolean(data.voting_open));
      await loadAdminData();
    } catch (lockError) {
      setAdminError(lockError.message || "Could not update voting status.");
    } finally {
      setVotingBusy(false);
    }
  }

  function goBackToDetails() {
    setError("");
    setPassword("");
    setPage("details");
  }

  function handleEmailChange(value) {
    setEmail(value);
    setPassword("");
    setError("");
  }

  async function handleDetailsSubmit(event) {
    event.preventDefault();
    setError("");
    if (isAdminEmail) {
      if (!password) {
        setError("Please enter the admin password.");
        return;
      }
      setSubmitting(true);
      try {
        const response = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ email: email.trim(), password })
        });
        const data = await response.json();
        if (!response.ok) {
          setError(data.error || "Haha! Nice try!");
          return;
        }
        setPassword("");
        setAdminTab("results");
        setPage("admin");
      } catch {
        setError("Unable to sign in right now. Please try again.");
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setSelected([]);
    setPage("options");
  }

  function toggleOption(id) {
    setError("");
    setSelected(current => current.includes(id)
      ? current.filter(value => value !== id)
      : current.length < REQUIRED ? [...current, id] : current);
  }

  async function submitVote() {
    setError("");
    if (votingOpen !== true) {
      setError(votingOpen === false ? "Voting is currently closed." : "Voting status is unavailable. Please contact the organizer.");
      return;
    }
    if (selected.length !== REQUIRED) {
      setError("Please select exactly five options.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: submitError } = await supabase.rpc("submit_poll_vote", {
        voter_name: name.trim(),
        voter_email: email.trim().toLowerCase(),
        selected_option_ids: selected
      });
      if (submitError) {
        setError(submitError.message || "Your response could not be saved.");
        return;
      }
      setSelected([]);
      setPage("thankyou");
    } catch {
      setError("Your response could not be saved. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateVerification(voter, isVerified) {
    setRowBusy(voter.id);
    setAdminError("");
    try {
      const response = await fetch("/api/admin/voters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: voter.id, is_verified: isVerified })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update voter status.");
      await loadAdminData();
    } catch (updateError) {
      setAdminError(updateError.message || "Could not update voter status.");
    } finally {
      setRowBusy("");
    }
  }

  async function removeVoter(voter) {
    const accepted = window.confirm(
      "Remove " + voter.email + " and all of their selections? This cannot be undone."
    );
    if (!accepted) return;
    setRowBusy(voter.id);
    setAdminError("");
    try {
      const response = await fetch("/api/admin/voters", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ id: voter.id })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not remove voter.");
      await loadAdminData();
    } catch (removeError) {
      setAdminError(removeError.message || "Could not remove voter.");
    } finally {
      setRowBusy("");
    }
  }

  async function logoutAdmin() {
    await fetch("/api/admin/logout", { method: "POST", credentials: "same-origin" });
    setName("");
    setEmail("");
    setPassword("");
    setAdminResults([]);
    setVoters([]);
    setAdminError("");
    setError("");
    setPage("details");
  }

  if (!isConfigured) return <SetupScreen />;
  if (loading) return <main className="app-shell"><div className="loading"><LoaderCircle className="spin" /> Loading poll…</div></main>;

  return <main className="app-shell">
    <header className="site-header">
      <div className="brand brand-logo"><img src="/codev-logo.avif" alt="CoDev" /></div>
      {page === "admin" && <button className="header-link" onClick={logoutAdmin}><LogOut size={15} /> Sign out</button>}
    </header>

    {page !== "admin" && <section className="contest-banner" aria-label="CoDev Pet Photo Contest Christmas banner">
      <img
        src="/contest-banner.webp"
        alt="Pet Lovers Club Pet Photo Contest — Have a Furry Christmas and a Happy New Year"
        fetchPriority="high"
      />
    </section>}

    <div className="main-content">
      {page === "details" && <section className="step-page narrow">
        <p className="eyebrow">{isAdminEmail ? "ADMIN ACCESS" : "DECEMBER 20–23, 2026"}</p>
        <h1>{isAdminEmail ? "Admin sign in" : <>Welcome to <span className="contest-title">CoDev Pet Photo Contest</span></>}</h1>
        {isAdminEmail
          ? <p className="intro">Enter the admin password to access voter verification and poll results.</p>
          : <div className="contest-copy">
              <h2>Who has the best Christmas outfit among the Pet Photo Contest entries?</h2>
              <p>Vote for your top 5 favorite Christmas pet photos and costumes!</p>
            </div>}
        {!isAdminEmail && votingOpen === false && <div className="voting-closed-message" role="status"><strong>Voting is closed.</strong><span>Thank you for your interest in the CoDev Pet Photo Contest.</span></div>}
        {!isAdminEmail && votingOpen === null && <div className="voting-closed-message" role="alert"><strong>Voting is temporarily unavailable.</strong><span>Please try again later or contact the contest organizer.</span></div>}
        {(isAdminEmail || votingOpen === true) && <form className="simple-form" onSubmit={handleDetailsSubmit}>
          {!isAdminEmail && <label>Full name<input value={name} onChange={event => setName(event.target.value)} placeholder="Your full name" autoComplete="name" required /></label>}
          <label>Email address<input value={email} onChange={event => handleEmailChange(event.target.value)} placeholder="you@example.com" type="email" autoComplete="email" required /></label>
          {isAdminEmail && <label>Admin password<input value={password} onChange={event => setPassword(event.target.value)} placeholder="Enter admin password" type="password" autoComplete="current-password" required /></label>}
          {error && <p className="error-message">{error}</p>}
          <button className="primary-button" type="submit" disabled={submitting || (!isAdminEmail && votingOpen !== true)}>
            {submitting ? <><LoaderCircle size={17} className="spin" /> Please wait…</> : isAdminEmail ? <>Sign in <ShieldCheck size={17} /></> : <>Continue <ArrowRight size={17} /></>}
          </button>
          {!isAdminEmail && <p className="fine-print">Already responded? Enter the same email address again to replace your previous five selections. Only your latest choices will count.</p>}
        </form>}
      </section>}

      {page === "options" && <section className="step-page">
        <button className="back-button" onClick={goBackToDetails}><ArrowLeft size={16} /> Back</button>
        <p className="eyebrow">YOUR RESPONSE</p>
        <div className="heading-row"><div><h1>Choose your top 5</h1><p className="intro">Pick the five Christmas pet photos and costumes you like best. You can update your choices later using the same email address.</p></div><span className="selection-count">{selectedCount} / {REQUIRED}</span></div>
        <div className="option-list">
          {options.map((option, index) => <button type="button" key={option.id} className={`option-row ${selected.includes(option.id) ? "is-selected" : ""}`} onClick={() => toggleOption(option.id)}>
            <span className="option-index">Entry {index + 1}</span>
            <span className="option-name">{option.label}</span>
            <span className="option-check">{selected.includes(option.id) && <Check size={16} />}</span>
          </button>)}
        </div>
        {votingOpen === false && <div className="voting-closed-message" role="status"><strong>Voting has been closed by the administrator.</strong><span>Your selections cannot be submitted while voting is closed.</span></div>}
        {votingOpen === null && <div className="voting-closed-message" role="alert"><strong>Unable to confirm voting status.</strong><span>Please return to the welcome page and try again.</span></div>}
        {error && <p className="error-message">{error}</p>}
        <button className="primary-button" onClick={submitVote} disabled={submitting || selectedCount !== REQUIRED || votingOpen !== true}>
          {submitting ? <><LoaderCircle className="spin" size={17} /> Submitting…</> : <>Submit response <ArrowRight size={17} /></>}
        </button>
        <p className="fine-print">Exactly five different options are required. Your email can be used again to update your response.</p>
      </section>}

      {page === "thankyou" && <section className="step-page narrow thankyou-page">
        <div className="success-mark"><Check size={25} /></div>
        <p className="eyebrow">RESPONSE RECEIVED</p>
        <h1>Thank you for your response!</h1>
        <p className="intro">Your selections have been saved. You can update your response at any time by submitting five new choices using the same email address.</p>
        <button className="secondary-button" onClick={goBackToDetails}>Submit an updated response <ArrowRight size={16} /></button>
      </section>}

      {page === "admin" && <section className="step-page admin-page">
        <div className="admin-title-row">
          <div><p className="eyebrow">ADMIN CONSOLE</p><h1>Poll administration</h1><p className="intro">Only verified voters are included in the results below.</p></div>
          <button className="refresh-button" onClick={loadAdminData} disabled={adminLoading} aria-label="Refresh admin data"><RefreshCw size={16} className={adminLoading ? "spin" : ""} /></button>
        </div>
        <div className={`voting-control ${votingOpen ? "is-open" : "is-closed"}`}>
          <div className="voting-control-copy">
            <span className="voting-control-label">VOTING STATUS</span>
            <strong>{votingOpen === true ? "Voting is open" : votingOpen === false ? "Voting is locked" : "Status unavailable"}</strong>
            <span>{votingOpen === true ? "Participants can submit or update their responses." : votingOpen === false ? "Participants cannot submit or update responses." : "Unable to read current voting status."}</span>
          </div>
          <button
            className={`voting-toggle-button ${votingOpen ? "lock-button" : "unlock-button"}`}
            onClick={() => setVotingLock(!votingOpen)}
            disabled={votingBusy || votingOpen === null}
          >
            {votingBusy ? <><LoaderCircle size={15} className="spin" /> Updating…</> : votingOpen ? "Lock voting" : "Reopen voting"}
          </button>
        </div>
        <div className="admin-tabs">
          <button className={adminTab === "results" ? "active" : ""} onClick={() => setAdminTab("results")}>Results</button>
          <button className={adminTab === "voters" ? "active" : ""} onClick={() => setAdminTab("voters")}>Voter verification <span>{voters.length}</span></button>
        </div>
        {adminError && <p className="error-message">{adminError}</p>}
        {adminTab === "results" && <div className="admin-panel">
          <div className="admin-summary"><strong>{verifiedCount}</strong><span>verified {verifiedCount === 1 ? "voter" : "voters"} included in results</span></div>
          <div className="results-toolbar">
            <span className="results-toolbar-label">Sort entries</span>
            <div className="results-sort-control" role="group" aria-label="Sort poll results">
              <button type="button" className={resultSort === "highest" ? "active" : ""} aria-pressed={resultSort === "highest"} onClick={() => setResultSort("highest")}>Highest first</button>
              <button type="button" className={resultSort === "lowest" ? "active" : ""} aria-pressed={resultSort === "lowest"} onClick={() => setResultSort("lowest")}>Lowest first</button>
              <button type="button" className={resultSort === "top5" ? "active" : ""} aria-pressed={resultSort === "top5"} onClick={() => setResultSort("top5")}>Top 5</button>
            </div>
            {resultSort === "top5" && <span className="results-sort-note">Showing the five highest-scoring entries.</span>}
          </div>
          {visibleAdminResults.map(item => <div className="result-item" key={item.option_id}>
            <div className="result-topline"><span>{item.label}</span><strong>{item.percent}%</strong></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.min(item.percent, 100)}%` }} /></div>
            <p className="result-count">{item.vote_count} {item.vote_count === 1 ? "vote" : "votes"}</p>
          </div>)}
          <p className="fine-print admin-note">Results recalculate automatically after verification changes or removals. This screen refreshes every 15 seconds.</p>
        </div>}
        {adminTab === "voters" && <div className="voter-list">
          <div className="voter-list-heading"><strong>{voters.length} submitted {voters.length === 1 ? "response" : "responses"}</strong><span>Verify legitimate voters; remove fake entries.</span></div>
          {voters.length === 0 && <p className="empty-state">No responses have been submitted yet.</p>}
          {voters.map(voter => <article className="voter-row" key={voter.id}>
            <div className="voter-details">
              <div className="voter-name">{voter.full_name || "No name provided"} <span className={voter.is_verified ? "status verified" : "status pending"}>{voter.is_verified ? "Verified" : "Pending"}</span></div>
              <div className="voter-email">{voter.email}</div>
              <div className="voter-choices">{(voter.options || []).join(" · ") || "No selections recorded"}</div>
              <div className="voter-date">Submitted {voter.created_at ? new Date(voter.created_at).toLocaleString() : ""}</div>
            </div>
            <div className="voter-actions">
              <button className={voter.is_verified ? "small-button subtle" : "small-button"} onClick={() => updateVerification(voter, !voter.is_verified)} disabled={rowBusy === voter.id}>
                {rowBusy === voter.id ? <LoaderCircle size={14} className="spin" /> : voter.is_verified ? "Unverify" : "Verify"}
              </button>
              <button className="icon-danger" onClick={() => removeVoter(voter)} disabled={rowBusy === voter.id} aria-label={"Remove " + voter.email}><Trash2 size={15} /></button>
            </div>
          </article>)}
        </div>}
      </section>}
    </div>
    <footer className="footer">CODEV PET PHOTO CONTEST · DEC 20–23, 2026</footer>
  </main>;
}

function SetupScreen() {
  return <main className="setup-shell"><section className="setup-card">
    <div className="brand brand-logo"><img src="/codev-logo.webp" alt="CoDev" /></div>
    <p className="eyebrow">SETUP REQUIRED</p><h1>Connect your poll database</h1>
    <p className="intro">Add your Supabase project URL and publishable key to the Vercel environment variables, then redeploy.</p>
  </section></main>;
}
