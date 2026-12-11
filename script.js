const visitCountElement = document.getElementById("visit-count");
let visitCount = 1;

try {
  const previousVisits = Number(localStorage.getItem("bookOfAnswersVisits")) || 0; // get saved visit count
  visitCount = previousVisits + 1;
  localStorage.setItem("bookOfAnswersVisits", visitCount); // save this visit
} catch {
  // The answer can still load when storage is unavailable.
}

const visitGreetings = [
  "Hi,\nfirst time seeing u.",
  "Hi again.\nIt's your 2nd visit.",
  "You came back.\n3 times now."
];

visitCountElement.textContent =
  visitGreetings[visitCount - 1] ?? `You've been here\n${visitCount} times.`;

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function readAnswerHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem("answerHistory") || "[]"); // load past answers
    if (!Array.isArray(stored)) return [];
    return stored.filter((entry) => entry &&
      ["id", "answer", "source", "url"].every((key) => typeof entry[key] === "string" && entry[key]) &&
      /^https?:\/\//i.test(entry.url));
  } catch {
    return [];
  }
}

const blockedOpening = /^(and|but|or|the|a|an)$/i;
const connectors = ["and", "but", "still", "while", "because"];

function collectFragments({ id, answer, source, url }) {
  return answer.split(/[,.!?;:]+/).flatMap((clause) => {
    const words = (clause.match(/[a-z]+(?:['’][a-z]+)*/gi) ?? [])
      .map((word) => word.toLowerCase())
      .filter((word, index, all) => word !== all[index - 1]);
    return words.flatMap((_, start) => {
      const fragments = [];
      for (let length = 2; length <= 5 && start + length <= words.length; length++) {
        fragments.push({ text: words.slice(start, start + length).join(" "), length, sourceId: id, source, url });
      }
      return fragments;
    });
  });
}

function reconstructAnswer(history) {
  const uniqueNews = [...new Map(history.map((entry) => [entry.id, entry])).values()];
  const pools = uniqueNews.map(collectFragments).filter((pool) => pool.length); // get bits from old answers
  if (pools.length < 2) return null;

  const count = 2 + Math.floor(Math.random() * (Math.min(4, pools.length) - 1));
  const minLength = count === 2 ? 4 : count === 3 ? 3 : 2;
  const maxLength = count === 2 ? 5 : 4;
  const available = pools.map((pool) => pool.filter(({ length }) => length >= minLength && length <= maxLength))
    .filter((pool) => pool.length);
  if (available.length < count) {
    return null;
  }

  const words = [];
  const sources = new Map();
  for (let index = 0; index < count; index++) {
    const eligible = index ? available : available.filter((pool) =>
      pool.some(({ text }) => !blockedOpening.test(text.split(" ")[0])));
    if (!eligible.length) return null;
    const pool = randomItem(eligible);
    available.splice(available.indexOf(pool), 1); // use each source once
    const fragment = randomItem(index ? pool : pool.filter(({ text }) => !blockedOpening.test(text.split(" ")[0])));
    const fragmentWords = fragment.text.split(" ");
    const previousWord = words.at(-1);
    const firstWord = fragmentWords[0];
    if (index && (previousWord === firstWord || (Math.random() < 0.45 && !connectors.includes(firstWord)))) {
      words.push(randomItem(connectors.filter((word) => word !== previousWord && word !== firstWord)));
    }
    words.push(...fragmentWords);
    sources.set(fragment.sourceId, { id: fragment.sourceId, source: fragment.source, url: fragment.url }); // remember where each bit came from
  }

  const sentence = words.filter((word, index) => word !== words[index - 1]).join(" ");
  return { type: "reconstructed", answer: sentence[0].toUpperCase() + sentence.slice(1) + ".", sources: [...sources.values()] };
}

const answerHistory = readAnswerHistory();
const forceReconstruction = new URLSearchParams(window.location.search).get("test") === "reconstructed"; // try a rebuilt answer in test mode
const originalThreshold = visitCount === 3 ? 0.6 : 0.35; // chance of an original answer
const shouldReconstruct = forceReconstruction || (visitCount >= 3 && Math.random() >= originalThreshold);
let currentResult = shouldReconstruct ? reconstructAnswer(answerHistory) : null; // rebuild from old answers
if (!currentResult) {
  const seenIds = new Set(answerHistory.map(({ id }) => id));
  const unseen = NEWS_ANSWERS.filter(({ id }) => !seenIds.has(id));
  const { id, answer, source, url } = randomItem(unseen.length ? unseen : NEWS_ANSWERS); // pick an unseen answer first
  currentResult = { type: "original", answer, sources: [{ id, source, url }] };
  answerHistory.push({ id, answer, source, url });
  try {
    localStorage.setItem("answerHistory", JSON.stringify(answerHistory)); // save answer history
  } catch {
    // Keep displaying the answer if storage is unavailable.
  }
}

function renderSource(result) {
  const link = document.getElementById("news-link");
  if (result.type === "original") {
    link.href = result.sources[0].url;
    return link;
  }

  const panel = document.createElement("div");
  panel.className = "content-width source-disclosure";
  const button = document.createElement("button");
  button.id = link.id;
  button.type = "button";
  button.textContent = link.textContent;
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "sourceList");

  const list = document.createElement("ul"); // list the sources used in the mix
  list.id = "sourceList";
  list.hidden = true;
  for (const { source, url } of result.sources) {
    const option = document.createElement("a");
    option.textContent = `${source} ↗`;
    option.href = url;
    option.target = "_blank";
    option.rel = "noopener noreferrer";
    const item = document.createElement("li");
    item.append(option);
    list.append(item);
  }

  button.addEventListener("click", () => {
    list.hidden = !list.hidden;
    button.setAttribute("aria-expanded", String(!list.hidden));
  });
  panel.append(list, button);
  link.replaceWith(panel);
  return button;
}

document.getElementById("answer").textContent = currentResult.answer;
const sourceButton = renderSource(currentResult);

console.log("visitCount:", visitCount);
console.log("answer type:", currentResult.type);
console.log("current answer:", currentResult.answer);
console.log("sources:", currentResult.sources);
console.log("answerHistory:", answerHistory);
console.log(currentResult.type === "reconstructed" ? "RECONSTRUCTED ANSWER ACTIVE" : "ORIGINAL ANSWER ACTIVE");

const backgroundWords = document.getElementById("backgroundWords");
const backgroundWordPool = currentResult.answer.toLowerCase().match(/[a-z]+/g) ?? [];

const backgroundSafeElements = [
  visitCountElement,
  document.getElementById("countdown"),
  document.getElementById("answer"),
  sourceButton
];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function overlaps(first, second) {
  return first.left < second.right && first.right > second.left &&
    first.top < second.bottom && first.bottom > second.top;
}

// Each row lists its occupied start/end positions as percentages of the cluster width.
const backgroundClusterTemplates = [
  [[[34, 73]], [[9, 97]], [[0, 59], [76, 93]], [[23, 69]], [[52, 82]]],
  [[[0, 53]], [[28, 96]], [[43, 72]], [[8, 36], [50, 100]], [[13, 49]]],
  [[[28, 64]], [[11, 83]], [[0, 39], [57, 100]], [[16, 88]], [[46, 69]]],
  [[[0, 78]], [[19, 100]], [[5, 37], [58, 88]], [[27, 63]], [[38, 57]]],
  [[[49, 77]], [[28, 62]], [[6, 35], [49, 85]], [[17, 98]], [[0, 72]]],
  [[[14, 64]], [[0, 77]], [[4, 26], [63, 89]], [[46, 100]], [[32, 79]], [[69, 93]]],
  [[[52, 90]], [[31, 100]], [[65, 92]], [[14, 38], [56, 79]], [[0, 58]], [[18, 42]]],
  [[[6, 48]], [[0, 65]], [[17, 40]], [[19, 39], [61, 88]], [[43, 100]], [[27, 85]], [[51, 75]]]
];

const backgroundMicroTemplates = [
  [[[8, 43], [48, 92]]],
  [[[0, 48], [55, 76]], [[27, 100]]],
  [[[31, 88]], [[0, 42], [61, 100]], [[18, 52]]],
  [[[12, 48], [56, 100]], [[0, 25], [31, 67]], [[49, 85]]]
];

let isExiting = false;

function renderBackgroundWords() {
  if (isExiting) return;
  const { clientWidth: width, clientHeight: height } = backgroundWords;
  const mobile = width < 768;
  const scrollRange = Math.max(0, document.documentElement.scrollHeight - height);

  // Use actual content bounds, with extra room around the answer and along the scroll path.
  const occupied = backgroundSafeElements.map((element) => {
    const isAnswer = element.id === "answer";
    let rect = element.getBoundingClientRect();
    if (isAnswer && element.textContent) {
      const text = document.createRange();
      text.selectNodeContents(element);
      rect = text.getBoundingClientRect();
    }
    const padding = isAnswer ? (mobile ? 30 : 50) : 12;
    const top = rect.top + window.scrollY;
    const bottom = rect.bottom + window.scrollY;
    return {
      left: rect.left - padding,
      right: rect.right + padding,
      top: top - padding - scrollRange,
      bottom: bottom + (element === sourceButton ? 8 : padding)
    };
  });

  const groups = [];
  const shapes = ["strip", "cells", "cut", "strip", "cells", "dense", "rounded", "cells"];
  const separators = [" | ", " / ", " : ", " . ", "_", " + ", " - "];
  const grayscaleBands = [[50, 75], [105, 135], [165, 195], [220]];
  const shapeOffset = Math.floor(randomBetween(0, shapes.length));
  const grayOffset = Math.floor(randomBetween(0, grayscaleBands.length));
  const firstDirection = Math.random() < 0.5 ? "normal" : "reverse";

  const answerZone = occupied[2];
  const margin = 8;
  const bandHeight = Math.max(0, answerZone.top);
  const bands = [[0, bandHeight], [answerZone.bottom, height]];
  const answerMidpoint = (answerZone.top + answerZone.bottom) / 2;
  const maxClusterWidth = Math.min(width * 0.48, mobile ? 190 : 240);
  const topCount = mobile ? 5 : 6;
  const bottomCount = mobile ? 6 : width < 1024 ? 7 : 8;
  const sourceZone = occupied[3];
  // Use shorter silhouettes in the shallow strip below the button on mobile.
  const edgeTemplates = mobile
    ? backgroundMicroTemplates.filter((template) => template.length === 2)
    : backgroundClusterTemplates.filter((template) => template.length === 5);
  const edgeMargin = 4;
  const favorLeft = Math.random() < 0.5;
  const upperZoneIndex = Math.floor(Math.random() * 4);
  const upperZones = [
    [[0.08, 0.24], [0.16, 0.43]],
    [[0.76, 0.93], [0.15, 0.39]],
    [[0.12, 0.30], [0.53, 0.85]],
    [[0.39, 0.67], [0.65, 0.88]]
  ];
  const upperClusters = [];

  // Place the lower fragments first so the footer gets its own distribution.
  const positions = [];
  for (const bandIndex of [1, 0]) {
    const [bandTop, bandBottom] = bands[bandIndex];
    const isBottom = bandIndex === 1;
    const clusterCount = isBottom ? bottomCount : topCount;
    const availableHeight = bandBottom - bandTop - margin * 2;
    for (let index = 0; index < clusterCount; index++) {
      const isMicro = isBottom ? index === 2 || index === 3 : index >= topCount - 2;
      if ((!isMicro && availableHeight < 35) || maxClusterWidth < 45) continue;
      const isMedium = index < (isBottom ? 2 : 1);
      const leftSide = (index % 2 === 0) === favorLeft;
      const edgeBias = index < 2 ? randomBetween(0.10, 0.23) : randomBetween(0.23, 0.43);
      let anchorX;
      let anchorY;
      if (isMicro) {
        const sideSpace = leftSide ? answerZone.left : width - answerZone.right;
        anchorX = sideSpace > 76
          ? (leftSide ? answerZone.left - 30 : answerZone.right + 30)
          : width * (leftSide ? randomBetween(0.20, 0.42) : randomBetween(0.58, 0.80));
        anchorY = sideSpace > 76
          ? (isBottom ? answerZone.bottom - 16 : answerZone.top + 16)
          : (isBottom ? answerZone.bottom + 16 : answerZone.top - 16);
      } else if (isBottom) {
        anchorX = width * (leftSide ? edgeBias : 1 - edgeBias);
        anchorY = index < 2 ? bandBottom - randomBetween(12, 38) : sourceZone.top - randomBetween(16, 40);
      } else if (upperClusters.length === 1 && Math.random() < 0.8) {
        // A nearby second fragment can share the same side without sharing an axis.
        const first = upperClusters[0];
        const inward = first.x < width / 2 ? 1 : -1;
        const vertical = first.y < bandBottom / 2 ? 1 : -1;
        anchorX = first.x + inward * randomBetween(0.38, 0.72) * (first.right - first.left);
        anchorY = first.y + vertical * randomBetween(0.60, 1.08) * (first.bottom - first.top);
      } else {
        const zone = upperClusters.length
          ? (upperZoneIndex + Math.floor(randomBetween(1, upperZones.length))) % upperZones.length
          : upperZoneIndex;
        const [xRange, yRange] = upperZones[zone];
        anchorX = width * randomBetween(...xRange);
        anchorY = bandBottom * randomBetween(...yRange);
      }
      const preferredWidth = Math.min(maxClusterWidth, isMicro ? randomBetween(45, 90)
        : !isBottom ? (isMedium ? randomBetween(110, 160) : randomBetween(70, 125))
        : maxClusterWidth * (isMedium ? randomBetween(0.68, 0.85) : randomBetween(0.50, 0.63)));
      const heightLimit = isMicro ? 25 : Math.min(availableHeight, mobile ? 76 : 90);
      const templates = isMicro ? backgroundMicroTemplates : backgroundClusterTemplates;
      const normalTemplate = templates[Math.floor(randomBetween(0, templates.length))];
      const edgeTop = Math.max(bandTop, sourceZone.bottom);
      const edgeHeight = bandBottom - edgeMargin - edgeTop;
      const edgeTemplate = edgeTemplates[Math.floor(randomBetween(0, edgeTemplates.length))];

      // Try the intended shape first, then compact it if the safe space is tight.
      for (let attempt = 0; attempt < 16; attempt++) {
        const compact = attempt >= 8;
        const atBottomEdge = isBottom && index < 2 && !compact && edgeHeight >= (mobile ? 14 : 34);
        const template = atBottomEdge ? edgeTemplate : normalTemplate;
        const minimumWidth = Math.min(maxClusterWidth, isMicro || (atBottomEdge && mobile) ? 45
          : isBottom ? (mobile ? 78 : 96) : isMedium ? 110 : 70);
        const clusterWidth = Math.max(minimumWidth,
          preferredWidth * (atBottomEdge && mobile ? 0.5 : compact || atBottomEdge ? 0.68 : 1));
        const rowGap = randomBetween(1, 1.5);
        const rowHeight = Math.min(atBottomEdge || isMicro ? 8 : (isMedium ? 10 : 8) - (compact ? 2 : 0),
          Math.floor(((atBottomEdge ? edgeHeight : heightLimit) - (template.length - 1) * rowGap) / template.length));
        if (rowHeight < 6) continue;
        const clusterHeight = template.length * rowHeight + (template.length - 1) * rowGap;
        const cluster = [];

        for (const [row, spans] of template.entries()) {
          const rowTop = row * (rowHeight + rowGap);
          for (const [start, end] of spans) {
            const spanWidth = clusterWidth * (end - start) / 100;
            const gap = randomBetween(1, 2);
            const count = isMicro || (atBottomEdge && mobile) ? 1
              : Math.max(1, Math.floor((spanWidth + gap) / (randomBetween(12, 18) + gap)));
            const weights = Array.from({ length: count }, () => randomBetween(0.85, 1.15));
            const totalWeight = weights.reduce((total, weight) => total + weight, 0);
            const contentWidth = spanWidth - (count - 1) * gap;
            let left = clusterWidth * start / 100;

            for (const weight of weights) {
              const shape = shapes[(positions.length + cluster.length + shapeOffset) % shapes.length];
              const blockWidth = contentWidth * weight / totalWeight;
              const offset = randomBetween(0, Math.min(0.5, rowHeight - 6));
              cluster.push({ shape, left, top: rowTop + offset, blockWidth, blockHeight: rowHeight - offset });
              left += blockWidth + gap;
            }
          }
        }

        let best;
        let bestDistance = Infinity;
        const placementMargin = isBottom ? margin : 6;
        let minTop = atBottomEdge ? edgeTop : bandTop + placementMargin;
        let maxTop = bandBottom - (atBottomEdge ? edgeMargin : placementMargin) - clusterHeight;
        if (isMicro) {
          // Small fragments may enter the center band beside the protected text.
          minTop = isBottom ? answerMidpoint : Math.max(placementMargin, answerZone.top - (compact ? 130 : 66));
          maxTop = (isBottom ? Math.min(height - margin, answerZone.bottom + (compact ? 130 : 66))
            : answerMidpoint) - clusterHeight;
        }
        if (maxTop < minTop) continue;
        for (let point = 0; point < 120; point++) {
          const left = randomBetween(placementMargin, width - placementMargin - clusterWidth);
          const top = randomBetween(minTop, maxTop);
          const bounds = { left, top, right: left + clusterWidth, bottom: top + clusterHeight };
          if (occupied.some((area) => overlaps(bounds, area))) continue;

          const centerX = left + clusterWidth / 2;
          const centerY = top + clusterHeight / 2;
          let distance = Math.hypot(centerX - anchorX, centerY - anchorY);
          for (const prior of upperClusters) {
            distance += 4 * (
              Math.max(0, 20 - Math.abs(centerX - prior.x)) +
              Math.max(0, 14 - Math.abs(centerY - prior.y)) +
              Math.max(0, 16 - Math.abs(centerX + prior.x - width))
            );
          }
          if (distance >= bestDistance) continue;
          best = bounds;
          bestDistance = distance;
        }
        if (!best) continue;

        positions.push(...cluster.map((block) => ({
          ...block, clusterId: positions.length, left: block.left + best.left, top: block.top + best.top
        })));
        if (!isBottom) upperClusters.push({
          ...best, x: best.left + clusterWidth / 2, y: best.top + clusterHeight / 2
        });
        const separation = isMicro ? randomBetween(5, 8)
          : isBottom ? randomBetween(7, 11) : randomBetween(9, mobile ? 12 : 18);
        occupied.push({
          left: best.left - separation, top: best.top - separation,
          right: best.right + separation, bottom: best.bottom + separation
        });
        break;
      }
    }
  }


  for (const { shape, left, top, blockWidth, blockHeight, clusterId } of positions) {
    if (!backgroundWordPool.length) break;

    const group = document.createElement("div");
    group.className = "background-word-group";
    group.dataset.shape = shape;
    group.dataset.clusterId = clusterId;
    const track = document.createElement("div");
    track.className = "background-word-track";

    const start = Math.floor(randomBetween(0, backgroundWordPool.length));
    const separator = separators[Math.floor(randomBetween(0, separators.length))];
    const phrase = backgroundWordPool.slice(start, start + Math.floor(randomBetween(1, 4))).join(separator);
    const wordSize = randomBetween(mobile ? 5 : 6, mobile ? 7 : 8);
    const repeats = Math.max(3, Math.ceil(blockWidth * 1.4 / ((phrase.length + separator.length) * wordSize * 0.55)));
    const copy = document.createElement("span");
    if (groups.length % 3 !== 1) {
      const marker = document.createElement("small");
      marker.textContent = `[${String(groups.length + 1).padStart(2, "0")}]`;
      copy.append(marker, " | ");
    }
    copy.append((phrase + separator).repeat(repeats));
    track.append(copy, copy.cloneNode(true));
    group.append(track);

    const band = grayscaleBands[(groups.length + grayOffset) % grayscaleBands.length];
    const gray = band[Math.floor(randomBetween(0, band.length))];
    const wordGray = gray <= 135 ? 239 : 32;
    const duration = blockWidth < 92 ? randomBetween(6, 10) :
      blockWidth < 145 ? randomBetween(9, 14) : randomBetween(12, 20);
    // Start with one of each direction, then choose independently.
    const direction = groups.length === 0 ? firstDirection :
      groups.length === 1 ? (firstDirection === "normal" ? "reverse" : "normal") :
        (Math.random() < 0.5 ? "normal" : "reverse");
    group.style.left = `${left}px`;
    group.style.top = `${top}px`;
    group.style.setProperty("--block-width", `${blockWidth}px`);
    group.style.setProperty("--block-height", `${blockHeight}px`);
    if (shape === "cells") {
      const maxCells = Math.max(3, Math.min(8, Math.floor(blockWidth / 5)));
      const cellCount = Math.floor(randomBetween(3, maxCells + 1));
      const cells = document.createElement("div");
      cells.className = "background-word-cells";
      for (let cell = 0; cell < cellCount; cell++) {
        const tile = document.createElement("span");
        const tone = gray + [0, 14, -14][cell % 3];
        tile.style.backgroundColor = `rgb(${tone}, ${tone}, ${tone})`;
        cells.append(tile);
      }
      group.prepend(cells);
      group.style.setProperty("--cell-width", `${100 / cellCount}%`);
    }
    group.style.setProperty("--block-gray", `rgb(${gray}, ${gray}, ${gray})`);
    group.style.setProperty("--word-gray", `rgb(${wordGray}, ${wordGray}, ${wordGray})`);
    group.style.setProperty("--block-opacity", randomBetween(0.30, 0.42));
    group.style.setProperty("--word-size", `${wordSize}px`);
    group.style.setProperty("--duration", `${duration}s`);
    group.style.setProperty("--delay", `${-randomBetween(0, duration)}s`);
    group.style.setProperty("--direction", direction);

    groups.push(group);
  }

  backgroundWords.replaceChildren(...groups);
}


// Measure again when the viewport or the content reflows.
const backgroundLayout = new ResizeObserver(renderBackgroundWords);
backgroundLayout.observe(backgroundWords);
backgroundSafeElements.forEach((element) => backgroundLayout.observe(element));
document.fonts.ready.then(() => {
  renderBackgroundWords();
  // Give the prepared page a paint before starting the clock.
  requestAnimationFrame(() => requestAnimationFrame(startCountdown));
});

function startCountdown() {
  const countdown = document.getElementById("countdown");
  const quickTest = new URLSearchParams(window.location.search).get("testCountdown") === "1";
  const deadline = performance.now() + (quickTest ? 5000 : 18000); // use 5 seconds for testing

  function tick() {
    const remaining = Math.max(0, deadline - performance.now());
    const seconds = Math.ceil(remaining / 1000);
    const display = `00:${String(seconds).padStart(2, "0")}`;
    if (countdown.textContent !== display) countdown.textContent = display;
    if (seconds === 0) {
      startExitSequence(); // start the exit at zero
    } else {
      window.setTimeout(tick, Math.ceil(remaining - (seconds - 1) * 1000));
    }
  }

  tick();
}

function scatterAnswerCharacters(answer) {
  const text = answer.firstChild;
  if (!text?.textContent) return;
  const bounds = answer.getBoundingClientRect();
  const range = document.createRange();
  const glyphs = [];
  let offset = 0;
  for (const character of text.textContent) {
    const start = offset;
    offset += character.length;
    if (!character.trim()) continue;
    range.setStart(text, start);
    range.setEnd(text, offset);
    glyphs.push({ character, rect: range.getBoundingClientRect() }); // save where each letter sits
  }
  if (!glyphs.length) return;

  const layer = document.createElement("span");
  layer.className = "answer-character-layer";
  layer.setAttribute("aria-hidden", "true");
  layer.style.color = getComputedStyle(answer).color;
  answer.classList.add("answer-scattering");
  answer.append(layer);

  // Match the original glyph baseline even when the sentence wraps.
  const probe = document.createElement("span");
  probe.className = "answer-char";
  probe.textContent = glyphs[0].character;
  layer.append(probe);
  range.selectNodeContents(probe);
  const baselineInset = range.getBoundingClientRect().top - probe.getBoundingClientRect().top;
  probe.remove();

  const stagger = Math.min(randomBetween(20, 45), 1000 / Math.max(1, glyphs.length - 1));
  const maxX = Math.min(180, innerWidth * 0.32);
  const maxY = Math.min(180, innerHeight * 0.28);
  const characters = glyphs.map(({ character, rect }, index) => {
    const span = document.createElement("span");
    span.className = "answer-char answer-char-drift";
    span.textContent = character;
    span.style.left = `${rect.left - bounds.left}px`;
    span.style.top = `${rect.top - bounds.top - baselineInset}px`;
    span.style.setProperty("--char-exit-x", `${randomBetween(maxX * 0.35, maxX)}px`);
    span.style.setProperty("--char-exit-y", `-${randomBetween(maxY * 0.35, maxY)}px`);
    span.style.setProperty("--char-exit-rotate", `${randomBetween(-5, 5)}deg`);
    span.style.setProperty("--char-exit-delay", `${400 + index * stagger + randomBetween(0, 100)}ms`); // let letters drift off one by one
    span.style.setProperty("--char-exit-duration", `${randomBetween(2800, 5000)}ms`);
    return span;
  });
  layer.append(...characters);
}

function startExitSequence() {
  if (isExiting) return;
  isExiting = true;
  backgroundLayout.disconnect(); // stop moving the background blocks
  sourceButton.closest("footer").inert = true;
  document.body.classList.add("answer-session-exiting");

  function drift(elements, delay, duration) {
    const x = Math.min(window.innerWidth * randomBetween(0.15, 0.30), 260);
    const y = Math.min(window.innerHeight * randomBetween(0.10, 0.24), 240);
    const rotation = randomBetween(-2.5, 2.5);

    for (const element of elements) {
      element.style.setProperty("--exit-opacity", element.style.getPropertyValue("--block-opacity") || "1");
      element.style.setProperty("--exit-x", `${x}px`);
      element.style.setProperty("--exit-y", `-${y}px`);
      element.style.setProperty("--exit-rotate", `${rotation}deg`);
      element.style.setProperty("--exit-duration", `${duration}ms`);
      element.style.setProperty("--exit-delay", `${delay}ms`);
      element.classList.add("answer-session-drift");
    }
  }

  const clusters = new Map();
  for (const block of backgroundWords.children) {
    const id = block.dataset.clusterId;
    if (!clusters.has(id)) clusters.set(id, []);
    clusters.get(id).push(block);
  }
  for (const blocks of clusters.values()) {
    drift(blocks, randomBetween(0, 350), randomBetween(3500, 5500));
  }

  for (const element of backgroundSafeElements) {
    if (element.id === "answer") scatterAnswerCharacters(element);
    else drift([element], randomBetween(450, 1200), randomBetween(4000, 7000));
  }

  const sourceList = document.getElementById("sourceList");
  if (sourceList && !sourceList.hidden) {
    const bounds = sourceList.getBoundingClientRect();
    const scrollOffset = sourceList.scrollTop;
    const visibleOptions = [];
    for (const option of sourceList.querySelectorAll("a")) {
      const rect = option.getBoundingClientRect();
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) option.style.visibility = "hidden";
      else visibleOptions.push(option);
      option.parentElement.style.top = `-${scrollOffset}px`;
    }
    sourceList.classList.add("source-list-exiting");
    for (const option of visibleOptions) {
      drift([option], randomBetween(450, 1200), randomBetween(4000, 6500));
    }
  }

  const animations = document.getAnimations().filter((animation) =>
    animation.animationName === "answer-session-drift" || animation.animationName === "source-list-fade" ||
    animation.animationName === "answer-char-drift");
  // Use each animation's end time, which includes its staggered start delay.
  const revealDelay = Math.max(0, ...animations.map((animation) =>
    animation.effect.getComputedTiming().endTime * 0.60 - (animation.currentTime ?? 0)));
  window.setTimeout(showBookCover, revealDelay); // show the cover while things fade

  Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    document.body.classList.add("answer-session-ended");
  });
}

function showBookCover() {
  document.getElementById("bookCoverStage").setAttribute("aria-hidden", "false");
  document.body.classList.add("cover-visible");
}
