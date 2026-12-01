// Paste into the DevTools console of a logged-in https://www.zhihu.com tab while
// test/bridge.py is running. Fetches profile + last 20 answers for each token
// (1.5 s between requests) and hands the raw data to the bridge.
// Keep batches to ~3–5 authors: the data travels in the URL fragment (~2 MB limit).
(async (tokens) => {
  const inc = "headline,description,badge,badge_v2,is_org,org_verify_status,is_advertiser,mcn_company," +
    "business,employments,answer_count,follower_count,voteup_count";
  const hinc = encodeURIComponent("data[*].content,question.title,question.id,created_time");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  for (const t of tokens) {
    const pr = await fetch(`/api/v4/members/${t}?include=${inc}`, { credentials: "include" });
    await sleep(1500);
    const hr = await fetch(`/api/v4/members/${t}/answers?include=${hinc}&offset=0&limit=20&sort_by=created`, { credentials: "include" });
    await sleep(1500);
    console.log(t, pr.status, hr.status);
    if (!pr.ok || !hr.ok) continue;
    const profile = await pr.json();
    const h = await hr.json();
    out.push({
      token: t,
      profile,
      history: {
        paging: { totals: h.paging && h.paging.totals },
        data: (h.data || []).map((a) => ({
          content: a.content,
          excerpt: a.excerpt,
          question: { id: a.question && a.question.id, title: a.question && a.question.title }
        }))
      }
    });
  }
  // Zhihu's CSP blocks fetch/form to localhost; a top-level navigation is allowed.
  location.href = "http://127.0.0.1:8765/recv#" + encodeURIComponent(JSON.stringify(out));
})(["author-token-1", "author-token-2"]);
