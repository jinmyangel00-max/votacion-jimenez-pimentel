export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function tallyLists(state) {
  const counts = new Map(state.lists.map((l) => [l.id, 0]));
  for (const vote of state.votes) {
    counts.set(vote.listId, (counts.get(vote.listId) || 0) + 1);
  }
  const totalVotes = state.votes.length;
  return state.lists.map((list) => {
    const votes = counts.get(list.id) || 0;
    return { ...list, votes, pct: pct(votes, totalVotes) };
  });
}

export function leaderIds(lists) {
  const max = Math.max(0, ...lists.map((l) => l.votes));
  if (max === 0) return [];
  return lists.filter((l) => l.votes === max).map((l) => l.id);
}

export function buildSeries(votes, openedAt, closedAt) {
  if (!openedAt) return [];
  const start = new Date(openedAt).getTime();
  const end = Math.max(start, closedAt ? new Date(closedAt).getTime() : Date.now());
  const totalMinutes = Math.max(1, (end - start) / 60000);
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 240, 360, 720, 1440, 2880];
  const bucketMinutes = steps.find((s) => totalMinutes / s <= 120) || Math.ceil(totalMinutes / 120);
  const bucketMs = bucketMinutes * 60000;
  const buckets = Math.max(1, Math.ceil((end - start) / bucketMs));
  const counts = new Array(buckets).fill(0);
  for (const vote of votes) {
    const t = new Date(vote.at).getTime();
    if (Number.isNaN(t) || t < start || t > end + bucketMs) continue;
    const index = Math.min(buckets - 1, Math.max(0, Math.floor((t - start) / bucketMs)));
    counts[index] += 1;
  }
  let cumulative = 0;
  return counts.map((count, index) => {
    cumulative += count;
    return {
      t: new Date(start + index * bucketMs).toISOString(),
      votes: count,
      cumulative
    };
  });
}

function gradeSortValue(grade) {
  const match = String(grade).match(/\d+/);
  return match ? Number(match[0]) : 999;
}

export function participationByGrade(state) {
  const map = new Map();
  for (const student of state.students) {
    const grade = (student.grade || 'Sin grado').trim() || 'Sin grado';
    if (!map.has(grade)) map.set(grade, { grade, total: 0, voted: 0 });
    const item = map.get(grade);
    item.total += 1;
    if (student.votedAt) item.voted += 1;
  }
  return [...map.values()]
    .map((item) => ({ ...item, pct: pct(item.voted, item.total) }))
    .sort((a, b) => gradeSortValue(a.grade) - gradeSortValue(b.grade) || a.grade.localeCompare(b.grade, 'es', { numeric: true }));
}

export function recentVotes(state, limit = 10) {
  const byId = new Map(state.students.map((s) => [s.id, s]));
  return [...state.votes]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, limit)
    .map((vote) => {
      const student = byId.get(vote.studentId);
      return {
        at: vote.at,
        studentName: student?.name || 'Estudiante',
        grade: student?.grade || '',
        section: student?.section || ''
      };
    });
}

export function buildOverview(state) {
  const lists = tallyLists(state);
  const totalStudents = state.students.length;
  const totalVotes = state.votes.length;
  return {
    status: state.election.status,
    openedAt: state.election.openedAt,
    closedAt: state.election.closedAt,
    totalStudents,
    totalVotes,
    remaining: Math.max(0, totalStudents - totalVotes),
    participation: pct(totalVotes, totalStudents),
    lists,
    leaderIds: leaderIds(lists),
    series: buildSeries(state.votes, state.election.openedAt, state.election.closedAt),
    byGrade: participationByGrade(state),
    recent: recentVotes(state),
    lastVoteAt: totalVotes ? [...state.votes].sort((a, b) => new Date(b.at) - new Date(a.at))[0].at : null
  };
}

export function buildResults(state) {
  const lists = tallyLists(state).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'es'));
  const winners = leaderIds(lists);
  let rank = 0;
  let previousVotes = null;
  const ranked = lists.map((list, index) => {
    if (previousVotes === null || list.votes !== previousVotes) rank = index + 1;
    previousVotes = list.votes;
    return { ...list, rank };
  });
  const totalStudents = state.students.length;
  const totalVotes = state.votes.length;
  return {
    institutionName: state.settings.institutionName,
    electionName: state.settings.electionName,
    logo: state.settings.logo,
    status: state.election.status,
    openedAt: state.election.openedAt,
    closedAt: state.election.closedAt,
    generatedAt: new Date().toISOString(),
    totalStudents,
    totalVotes,
    remaining: Math.max(0, totalStudents - totalVotes),
    participation: pct(totalVotes, totalStudents),
    lists: ranked,
    winnerIds: winners,
    byGrade: participationByGrade(state)
  };
}
