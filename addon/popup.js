/*
 * Works out what the software a mail is about costs for a team of your size.
 *
 * Of the open mail it reads one thing, the sender's address, and puts the part
 * behind the @ in the box. It asks the free API of Skip The Rest
 * (https://skiptherest.com/api), and only after you press "Show the cost". What
 * is sent: what stands in the box, and the number of people. Nothing of the mail
 * itself leaves Thunderbird, and nothing is sent before that press.
 *
 * Copyright (c) 2026 Skip The Rest. MIT License.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
'use strict';

const API = 'https://skiptherest.com/api/cost';
const form = document.getElementById('ask');
const toolBox = document.getElementById('tool');
const peopleBox = document.getElementById('people');
const answer = document.getElementById('answer');

start();

async function start() {
  const { people } = await browser.storage.local.get({ people: 5 });
  peopleBox.value = people;
  toolBox.value = await senderSite();
  (toolBox.value ? peopleBox : toolBox).select();
}

// People write from these too, so they say nothing about a tool.
const MAILBOXES = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|aol|gmx|web|proton|protonmail|pm|fastmail|mail|yandex|zohomail)\.[a-z]{2,3}(\.[a-z]{2})?$/i;

async function senderSite() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const shown = await browser.messageDisplay.getDisplayedMessages(tab.id);
  const [message] = shown.messages || shown;
  const [, site] = /@([a-z0-9-]+(?:\.[a-z0-9-]+)+)>?\s*$/i.exec((message && message.author) || '') || [];
  return !site || MAILBOXES.test(site) ? '' : site.toLowerCase();
}

function siteOf(address) {
  try {
    const url = new URL(address);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/^www\./, '') : '';
  } catch (error) {
    return '';
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const typed = toolBox.value.trim();
  ask(siteOf(typed) || typed);
});

async function ask(tool) {
  const people = Math.round(Number(peopleBox.value));
  browser.storage.local.set({ people });
  answer.replaceChildren(el('p', 'One moment...', 'small'));
  try {
    let data;
    for (const name of namesFor(tool)) {
      data = await fetchCost(name, people);
      if (!data.error || choicesIn(data.error).length) break;
    }
    answer.replaceChildren(...(data.error ? showError(data.error, tool) : showCost(data)));
  } catch (error) {
    answer.replaceChildren(el('p', 'No answer just now. Try again in a minute.'));
  }
}

// mail.example.com is tried as it stands first, then as example.com.
function namesFor(tool) {
  const names = [tool];
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(tool)) {
    const parts = tool.split('.');
    while (parts.length > 2) {
      parts.shift();
      names.push(parts.join('.'));
    }
  }
  return names;
}

async function fetchCost(tool, people) {
  const response = await fetch(`${API}?${new URLSearchParams({ tool, people })}`, {
    signal: AbortSignal.timeout(15000),
  });
  return response.json();
}

// One maker can have several tools: "Zoho Books (zoho-books, in invoices-and-books)".
function choicesIn(message) {
  return [...message.matchAll(/([^,:()]+) \(([a-z0-9-]+), in [a-z0-9-]+\)/g)]
    .map(([, name, id]) => ({ name: name.replace(/^ *and /, '').trim(), id }));
}

function showError(message, tool) {
  const choices = choicesIn(message);
  if (!choices.length) {
    return [
      el('p', `We have no prices for \u201c${tool}\u201d.`),
      el('p', 'We only cover the tools listed on Skip The Rest. Many makers mail from another address than their site: try the name.', 'small'),
    ];
  }
  const nodes = [el('p', choices.length > 1 ? 'Which one do you mean?' : 'Do you mean this one?')];
  for (const { name, id } of choices) {
    const button = el('button', name, 'pick');
    button.type = 'button';
    button.addEventListener('click', () => {
      toolBox.value = name;
      ask(id);
    });
    nodes.push(button);
  }
  return nodes;
}

function showCost(data) {
  const costs = data.costs || {};
  const nodes = [
    el('div', `${data.name}, for ${data.for}`, 'name'),
    el('div', costs.says === 'not known' ? 'No price found for this many people' : costs.says, 'sum'),
  ];
  if (costs.how) nodes.push(el('p', costs.how));
  else if (costs.plan) nodes.push(el('p', `Plan: ${costs.plan}`));

  const others = data.with_more_or_less || [];
  if (others.length) {
    const table = el('table');
    for (const other of others) {
      const row = el('tr');
      const head = el('th', other.for);
      head.scope = 'row';
      row.append(head, el('td', other.costs + (other.plan ? ` (${other.plan})` : '')));
      table.append(row);
    }
    nodes.push(table);
  }

  const seen = (costs.seen_at || [])[0];
  if (seen) {
    const line = el('p', 'Price seen on ', 'small');
    line.append(link(seen.page, 'the maker\u2019s page'), ` on ${seen.seen}. Look there before you buy.`);
    nodes.push(line);
  }
  if (String(data.page).startsWith('https://skiptherest.com/')) {
    const line = el('p');
    line.append(link(data.page, 'Limits and what to check first'));
    nodes.push(line);
  }
  return nodes;
}

function link(address, text) {
  const a = el('a', text);
  if (/^https:/.test(address)) a.href = address;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
