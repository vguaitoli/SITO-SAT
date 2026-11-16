/** A date change changes the section, never membership or the event identifier. */
export function tripHistory(events, joinedSlugs, today, completedSlugs = []) {
  const myTours = events.filter(event => joinedSlugs.includes(event.slug)).sort((a, b) => b.startDate.localeCompare(a.startDate));
  return {
    myTours,
    completedTours: myTours.filter(event => event.endDate.slice(0, 10) < today || completedSlugs.includes(event.slug)),
    upcomingTours: myTours.filter(event => event.endDate.slice(0, 10) >= today && !completedSlugs.includes(event.slug)).sort((a, b) => a.startDate.localeCompare(b.startDate)),
  };
}
