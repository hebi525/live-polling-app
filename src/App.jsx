import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, RefreshCw, Vote } from "lucide-react";
import { isConfigured, supabase } from "./supabase";

const REQUIRED = 5;
const RESULTS_PATH = "/results";

export default function App() {
  const [page, setPage] = useState(window.location.pathname === RESULTS_PATH ? "results" : "details");
  const [options, setOptions] = useState([]);
  const [results, setResults] = useState([]);
  const [voterCount, setVoterCount] = useState(0);
  const [totalSelections, setTotalSelections] = useState(0);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadPoll = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    const [{ data: optionData, error: optionError }, { data: resultData, error: resultError }, { data: voteData, error: voteError }] = await Promise.all([
      supabase.from("poll_options").select("id,label,position").eq("is_active", true).order("position"),
      supabase.from("poll_results").select("option_id,label,position,vote_count").order("position"),
      supabase.from("votes").select("participant_id")
    ]);
    if (optionError || resultError || voteError) {
      setError(optionError?.message || resultError?.message || voteError?.message || "Could not load poll data.");
    } else {
      setOptions(optionData || []);
      setResults(resultData || []);
      setVoterCount(new Set((voteData || []).map(v => v.participant_id)).size);
      setTotalSelections((voteData || []).length);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadPoll();
    if (!supabase) return;
    const channel = supabase.channel("live-poll-results")
      .on("postgres_changes", { event: "*", schema: "public", table: "votes" }, () => loadPoll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadPoll]);

  useEffect(() => {
    const handlePopState = () => {
      setPage(window.location.pathname === RESULTS_PATH ? "results" : "details");
      setError("");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(nextPage) {
    const path = nextPage === "results" ? RESULTS_PATH : "/";
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
    setPage(nextPage);
    setError("");
  }

  const selectedCount = selected.length;
  const orderedResults = useMemo(() => [...results].sort((a, b) => Number(b.vote_count) - Number(a.vote_count) || a.position - b.position), [results]);

  function continueToOptions(event) {
    event.preventDefault();
    setError("");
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
    if (selected.length !== REQUIRED) {
      setError("Please select exactly five options.");
      return;
    }
    setSubmitting(true);
    const { error: submitError } = await supabase.rpc("submit_poll_vote", {
      voter_name: name.trim(),
      voter_email: email.trim().toLowerCase(),
      selected_option_ids: selected
    });
    setSubmitting(false);
    if (submitError) {
      const message = submitError.message || "Your vote could not be submitted.";
      setError(message.toLowerCase().includes("already submitted") || message.toLowerCase().includes("duplicate")
        ? "This email address has already submitted a vote."
        : message);
      return;
    }
    await loadPoll();
    navigate("results");
  }

  if (!isConfigured) return <SetupScreen />;
  if (loading) return <main className="app-shell"><div className="loading"><LoaderCircle className="spin" /> Loading poll…</div></main>;

  return <main className="app-shell">
    <header className="site-header">
      <div className="brand"><span className="brand-mark"><Vote size={17} /></span><span>LIVE POLL</span></div>
      {page === "results" ? <button className="header-link" onClick={() => navigate("details")}>Participate <ArrowRight size={15} /></button> : <button className="header-link" onClick={() => navigate("results")}>View results <ArrowRight size={15} /></button>}
    </header>

    <div className="main-content">
      {page === "details" && <section className="step-page narrow">
        <p className="eyebrow">PARTICIPANT DETAILS</p>
        <h1>Before you vote</h1>
        <p className="intro">Please enter your details to continue to the poll.</p>
        <form className="simple-form" onSubmit={continueToOptions}>
          <label>Full name<input value={name} onChange={event => setName(event.target.value)} placeholder="Your full name" autoComplete="name" required /></label>
          <label>Email address<input value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" type="email" autoComplete="email" required /></label>
          {error && <p className="error-message">{error}</p>}
          <button className="primary-button" type="submit">Continue <ArrowRight size={17} /></button>
          <p className="fine-print">Your details are used to validate your participation. Your email will not appear in public results.</p>
        </form>
      </section>}

      {page === "options" && <section className="step-page">
        <button className="back-button" onClick={() => navigate("details")}><ArrowLeft size={16} /> Back</button>
        <p className="eyebrow">YOUR VOTE</p>
        <div className="heading-row"><div><h1>Select your options</h1><p className="intro">Choose exactly five options to submit your vote.</p></div><span className="selection-count">{selectedCount} / {REQUIRED}</span></div>
        <div className="option-list">
          {options.map((option, index) => <button type="button" key={option.id} className={`option-row ${selected.includes(option.id) ? "is-selected" : ""}`} onClick={() => toggleOption(option.id)}>
            <span className="option-index">{String(index + 1).padStart(2, "0")}</span>
            <span className="option-name">{option.label}</span>
            <span className="option-check">{selected.includes(option.id) && <Check size={16} />}</span>
          </button>)}
        </div>
        {error && <p className="error-message">{error}</p>}
        <button className="primary-button" onClick={submitVote} disabled={submitting || selectedCount !== REQUIRED}>
          {submitting ? <><LoaderCircle className="spin" size={17} /> Submitting…</> : <>Submit votes <ArrowRight size={17} /></>}
        </button>
        <p className="fine-print">You must select exactly five options. Only one submission is allowed per email address.</p>
      </section>}

      {page === "results" && <section className="step-page results-page">
        <p className="eyebrow">POLL RESULTS</p>
        <h1>Current results</h1>
        <div className="voter-summary"><strong>{voterCount}</strong><span>{voterCount === 1 ? "person has" : "people have"} voted</span><button className="refresh-button" onClick={loadPoll} aria-label="Refresh results"><RefreshCw size={15} /></button></div>
        <div className="results-list">
          {orderedResults.map((item, index) => {
            const count = Number(item.vote_count || 0);
            const percent = totalSelections ? Math.round(count / totalSelections * 100) : 0;
            return <div className="result-item" key={item.option_id}>
              <div className="result-topline"><span>{item.label}</span><strong>{percent}%</strong></div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${Math.min(percent, 100)}%` }} /></div>
              <p className="result-count">{count} {count === 1 ? "vote" : "votes"}</p>
            </div>;
          })}
        </div>
        <p className="fine-print results-note">Percentages show each option's share of all selections. Results update automatically.</p>
      </section>}
    </div>
    <footer className="footer">LIVE POLL</footer>
  </main>;
}

function SetupScreen() {
  return <main className="setup-shell"><section className="setup-card">
    <div className="brand"><span className="brand-mark"><Vote size={17} /></span><span>LIVE POLL</span></div>
    <p className="eyebrow">SETUP REQUIRED</p><h1>Connect your poll database</h1>
    <p className="intro">Add your Supabase project URL and publishable key to the Vercel environment variables, then redeploy.</p>
  </section></main>;
}
