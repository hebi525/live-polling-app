import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, LoaderCircle, Radio, RefreshCw, Vote } from "lucide-react";
import { isConfigured, supabase } from "./supabase";

const REQUIRED = 5;

export default function App() {
  const [options, setOptions] = useState([]);
  const [results, setResults] = useState([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [hasVoted, setHasVoted] = useState(false);

  const totalSelections = useMemo(() => results.reduce((sum, item) => sum + Number(item.vote_count || 0), 0), [results]);
  const totalVoters = totalSelections / REQUIRED;

  const loadPoll = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    setError("");
    const [{ data: optionData, error: optionError }, { data: resultData, error: resultError }] = await Promise.all([
      supabase.from("poll_options").select("id,label,position").eq("is_active", true).order("position"),
      supabase.from("poll_results").select("option_id,label,position,vote_count").order("position")
    ]);
    if (optionError || resultError) setError(optionError?.message || resultError?.message || "Could not load poll data.");
    else { setOptions(optionData || []); setResults(resultData || []); }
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

  function toggleOption(id) {
    setMessage(""); setError("");
    setSelected(current => current.includes(id) ? current.filter(x => x !== id) : current.length < REQUIRED ? [...current, id] : current);
  }

  async function submitVote(event) {
    event.preventDefault();
    setMessage(""); setError("");
    if (selected.length !== REQUIRED) { setError("Please select exactly 5 options."); return; }
    setSubmitting(true);
    const { error: submitError } = await supabase.rpc("submit_poll_vote", {
      voter_name: name.trim(),
      voter_email: email.trim().toLowerCase(),
      selected_option_ids: selected
    });
    setSubmitting(false);
    if (submitError) {
      const msg = submitError.message || "Your vote could not be submitted.";
      setError(msg.toLowerCase().includes("duplicate") || msg.toLowerCase().includes("already voted")
        ? "This email address has already submitted a vote."
        : msg);
      return;
    }
    setHasVoted(true);
    setMessage("Your vote has been submitted. Thanks for participating!");
    setSelected([]);
    await loadPoll();
  }

  if (!isConfigured) return <SetupScreen />;
  if (loading) return <main className="shell"><div className="loading"><LoaderCircle className="spin" /> Loading poll…</div></main>;

  return <main className="shell">
    <header className="topbar"><div className="brand"><span className="brand-icon"><Vote size={19}/></span><span>LIVE POLL</span></div><span className="live"><i/> LIVE RESULTS</span></header>
    <section className="hero">
      <div className="eyebrow">COMMUNITY POLL</div>
      <h1>Cast your vote.</h1>
      <p>Choose the five options that matter most to you. Results update as votes come in.</p>
    </section>
    <section className="stats">
      <div><strong>{Math.floor(totalVoters)}</strong><span>Participants</span></div>
      <div><strong>{totalSelections}</strong><span>Total selections</span></div>
      <div><strong>{options.length}</strong><span>Available options</span></div>
    </section>
    <div className="content-grid">
      <section className="panel form-panel">
        <div className="panel-heading"><div><span className="step">01</span><h2>Your details</h2></div><span className="required">REQUIRED</span></div>
        <form onSubmit={submitVote}>
          <label>Full name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Enter your name" autoComplete="name" required disabled={hasVoted}/></label>
          <label>Email address<input value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" type="email" autoComplete="email" required disabled={hasVoted}/></label>
          <div className="panel-heading option-heading"><div><span className="step">02</span><h2>Select your options</h2></div><span className="counter">{selected.length} / {REQUIRED}</span></div>
          <p className="helper">Select exactly five options to submit your vote.</p>
          <div className="options">
            {options.map((option, index) => <button type="button" key={option.id} className={`option ${selected.includes(option.id) ? "selected" : ""}`} onClick={()=>toggleOption(option.id)} disabled={hasVoted}>
              <span className="option-number">{String(index+1).padStart(2,"0")}</span><span className="option-label">{option.label}</span><span className="check">{selected.includes(option.id) && <Check size={16}/>}</span>
            </button>)}
          </div>
          {error && <div className="notice error"><CircleAlert size={17}/>{error}</div>}
          {message && <div className="notice success"><Check size={17}/>{message}</div>}
          <button className="submit" type="submit" disabled={submitting || hasVoted || selected.length !== REQUIRED}>
            {submitting ? <><LoaderCircle className="spin" size={17}/> Submitting…</> : hasVoted ? "Vote submitted" : `Submit my ${REQUIRED} votes`}
          </button>
          <p className="privacy">One submission per email address. Your email is not displayed publicly.</p>
        </form>
      </section>
      <section className="panel results-panel">
        <div className="results-title"><div><span className="step">LIVE</span><h2>Current results</h2></div><button className="refresh" onClick={loadPoll} aria-label="Refresh results"><RefreshCw size={16}/></button></div>
        <p className="helper">Ranked by number of selections.</p>
        <div className="results-list">
          {results.map((item, index) => {
            const count = Number(item.vote_count || 0);
            const percent = totalSelections ? Math.round(count / totalSelections * 100) : 0;
            return <div className="result" key={item.option_id}>
              <div className="result-meta"><span><b>{String(index+1).padStart(2,"0")}</b>{item.label}</span><strong>{count}</strong></div>
              <div className="track"><div className="fill" style={{width:`${percent}%`}}/></div>
              <div className="percent">{percent}% of selections</div>
            </div>;
          })}
          {!results.length && <p className="empty">No results yet. Be the first to vote.</p>}
        </div>
        <div className="results-foot"><Radio size={15}/> Updates automatically when votes are submitted.</div>
      </section>
    </div>
    <footer>LIVE POLL <span>•</span> Powered by Supabase</footer>
  </main>;
}

function SetupScreen() {
  return <main className="setup-shell"><div className="setup-card"><div className="brand"><span className="brand-icon"><Vote size={19}/></span><span>LIVE POLL</span></div><div className="eyebrow">ALMOST READY</div><h1>Connect your poll database.</h1><p>This app is built. Add your Supabase project URL and public anon key to the environment variables, then run the SQL setup file included with the project.</p><div className="setup-steps"><span>1</span><div><b>Create a Supabase project</b><small>Use the SQL file in <code>supabase/schema.sql</code>.</small></div><span>2</span><div><b>Set environment variables</b><small>Copy <code>.env.example</code> to <code>.env.local</code>.</small></div><span>3</span><div><b>Run and deploy</b><small>Follow the included README instructions.</small></div></div></div></main>;
}
