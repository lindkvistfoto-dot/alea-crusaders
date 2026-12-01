/* Only the authenticated candidate diagnostic establishes membership in a release package. */
function createReleasePackages(active, archive) {
  const groups = new Map();

  function createGroup(number) {
    const element = document.createElement('details');
    element.className = 'panel release-package';
    element.dataset.releasePackage = number;
    const summary = document.createElement('summary');
    const heading = document.createElement('strong');
    const status = document.createElement('span');
    status.className = 'muted';
    summary.append(heading, status);
    const link = document.createElement('a');
    link.href = 'https://github.com/lindkvistfoto-dot/alea-crusaders/pull/' + number;
    link.textContent = 'Öppna kodpaket #' + number + ' på GitHub';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const members = document.createElement('div');
    members.className = 'package-members';
    members.setAttribute('role', 'group');
    members.setAttribute('aria-label', 'Ingående PR');
    element.append(summary, link, members);
    const group = {number, element, heading, status, members, published:false};
    groups.set(number, group);
    return group;
  }

  function update(group) {
    const children = [...group.members.children];
    if (!children.length) {
      group.element.remove();
      groups.delete(group.number);
      return;
    }
    const failed = children.some(card => card.dataset.packageStage === 'failed');
    const pending = children.some(card => card.dataset.packageStage === 'group_pending');
    const label = group.published ? 'Publicerat i LIVE' : failed ? 'Publiceringen misslyckades' :
      pending ? 'Inväntar publicering' : 'Samlad granskning';
    group.heading.textContent = 'Kodpaket #' + group.number + (group.title ? ' · ' + group.title : '');
    group.status.textContent = label + ' · ' + children.length + ' ingående PR';
    if (group.published) group.element.querySelector(':scope > [data-pr]')?.remove();
    const container = group.published ? archive : active;
    if (group.element.parentElement !== container) container.append(group.element);
  }

  function place(card, info) {
    const previous = groups.get(Number(card.dataset.packageNumber));
    if (previous && previous.number !== info?.number) {
      card.remove();
      delete card.dataset.packageNumber;
      delete card.dataset.packageStage;
      update(previous);
    }
    if (!info) return;
    const group = groups.get(info.number) || createGroup(info.number);
    group.published ||= info.published;
    card.dataset.packageNumber = info.number;
    card.dataset.packageStage = info.stage;
    const duplicate = group.members.querySelector('[data-pr="' + card.dataset.pr + '"]');
    if (duplicate && duplicate !== card) duplicate.remove();
    if (card.parentElement !== group.members) group.members.append(card);
    update(group);
  }

  function queueRows(rows) {
    const visible = rows.filter(pr => !groups.has(Number(pr.number)));
    for (const group of groups.values()) {
      const parent = rows.find(pr => Number(pr.number) === group.number);
      if (parent && parent.title !== group.title) {
        group.title = parent.title;
        update(group);
      }
      if (!group.published) visible.push({number:group.number, title:'Kodpaket' + (group.title ? ' · ' + group.title : ''), baseRef:'main'});
    }
    return visible;
  }

  function searchHistory(query) {
    for (const group of groups.values()) {
      if (!group.published) continue;
      const matchesParent = !query || String(group.number) === query || group.heading.textContent.toLowerCase().includes(query);
      let matchedChild = false;
      for (const child of group.members.children) {
        const matchesChild = child.dataset.pr === query || child.querySelector('h2')?.textContent.toLowerCase().includes(query);
        child.hidden = !matchesParent && !matchesChild;
        matchedChild ||= matchesChild;
      }
      group.element.hidden = !matchesParent && !matchedChild;
      if (query && matchedChild) group.element.open = true;
    }
  }

  function attachParent(card) {
    const group = groups.get(Number(card.dataset.pr));
    if (!group || !card.classList.contains('pr-disclosure')) return;
    group.element.querySelector(':scope > [data-pr]')?.remove();
    if (group.published) card.remove();
    else group.members.before(card);
  }

  return {place, queueRows, searchHistory, attachParent, has:number => groups.has(Number(number)),
    select(value) {
      for (const group of groups.values()) if (!group.published)
        group.element.hidden = value !== 'all' && value !== String(group.number);
    }};
}
