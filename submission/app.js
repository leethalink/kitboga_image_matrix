const skipButton = document.getElementById("skipButton");
const gameOverlay = document.getElementById("gameOverlay");
const matrixTiles = document.querySelectorAll(".matrix-tile");
const responseBox = document.getElementById("responseBox");
const retryButton = document.getElementById("retryButton");
const returnButton = document.getElementById("returnButton");

const THEMES = ["sports", "animal", "transportation"];

const ALTERNATE_RULES = {
  sports: ["colors", "direction", "subject_count", "flying"],
  animal: ["colors", "direction", "subject_count", "flying", "age"],
  transportation: ["colors", "direction", "subject_count", "flying"]
};

let themeBag = [];
let currentMatrix = null;
let attemptCount = 0;
let completionSent = false;

const MAX_ATTEMPTS_BEFORE_SUCCESS = 7;

function sendSuccessToGameShell() {
  if (completionSent) {
    return;
  }

  completionSent = true;
  window.top.postMessage({ type: "success" }, "*");
}

function sendFailToGameShell() {
  if (completionSent) {
    return;
  }

  completionSent = true;
  window.top.postMessage({ type: "fail" }, "*");
}

skipButton.addEventListener("click", function () {
  attemptCount = 0;
  completionSent = false;

  gameOverlay.classList.add("show");
  skipButton.style.display = "none";
  loadNextThemeMatrix();
});

retryButton.addEventListener("click", function () {
  if (retryButton.dataset.action === "complete") {
    sendSuccessToGameShell();
    return;
  }

  loadNextThemeMatrix();
});

returnButton.addEventListener("click", function () {
  sendFailToGameShell();

  gameOverlay.classList.remove("show");
  skipButton.style.display = "block";
  resetTileStates();
  clearResponse();

  retryButton.textContent = "Try Again";
  retryButton.dataset.action = "retry";
  retryButton.classList.add("hidden");
  returnButton.classList.add("hidden");
});

function loadNextThemeMatrix() {
  resetTileStates();
  clearResponse();

  retryButton.textContent = "Try Again";
  retryButton.dataset.action = "retry";

  retryButton.classList.add("hidden");
  returnButton.classList.add("hidden");

  const theme = getNextTheme();
  currentMatrix = buildMatrixForTheme(theme);
  renderTiles(currentMatrix.items);
}

function buildMatrixForTheme(theme) {
  const rules = ALTERNATE_RULES[theme] || [];
  return buildRecipeMatrix(theme, rules);
}

function buildRecipeMatrix(theme, alternateRules) {
  const items = getImagesByTheme(theme);
  const subgroupBuckets = groupBy(items, "subgroup");

  const mainSubgroups = Object.keys(subgroupBuckets).filter(function (name) {
    return subgroupBuckets[name].length >= 3;
  });

  const shuffledMain = shuffleArray([...mainSubgroups]);

  for (const mainSubgroup of shuffledMain) {
    const oddSubgroupOptions = Object.keys(subgroupBuckets).filter(function (name) {
      return name !== mainSubgroup && subgroupBuckets[name].length >= 1;
    });

    const shuffledOdds = shuffleArray([...oddSubgroupOptions]);

    for (const oddSubgroup of shuffledOdds) {
      const mains = subgroupBuckets[mainSubgroup];
      const odds = subgroupBuckets[oddSubgroup];

      for (let i = 0; i < mains.length; i += 1) {
        for (let j = i + 1; j < mains.length; j += 1) {
          for (let k = j + 1; k < mains.length; k += 1) {
            const triple = [mains[i], mains[j], mains[k]];

            for (const oddItem of odds) {
              const matrixItems = shuffleArray([...triple, oddItem]);

              const primaryInfo = getUniqueOddInfo(matrixItems, function (item) {
                return item.subgroup;
              });

              if (!primaryInfo) {
                continue;
              }

              const shuffledRules = shuffleArray([...alternateRules]);

              for (const rule of shuffledRules) {
                const alternateInfo = getAlternateOddInfo(matrixItems, rule);

                if (!alternateInfo) {
                  continue;
                }

                if (primaryInfo.oddIndex === alternateInfo.oddIndex) {
                  continue;
                }

                return {
                  theme,
                  items: matrixItems,
                  primaryIndex: primaryInfo.oddIndex,
                  alternateIndex: alternateInfo.oddIndex,
                  primaryReason: buildPrimaryReason(matrixItems[primaryInfo.oddIndex]),
                  alternateReason: buildAlternateReason(rule, alternateInfo.oddValue)
                };
              }
            }
          }
        }
      }
    }
  }

  return buildFallbackMatrix(theme);
}

function getUniqueOddInfo(items, valueGetter) {
  const values = [];

  for (const item of items) {
    const value = valueGetter(item);

    if (value === null || value === undefined || value === "") {
      return null;
    }

    values.push(String(value));
  }

  const counts = countValues(values);
  const entries = Object.entries(counts).sort(function (a, b) {
    return b[1] - a[1];
  });

  if (entries.length !== 2) {
    return null;
  }

  if (entries[0][1] !== 3 || entries[1][1] !== 1) {
    return null;
  }

  const oddValue = entries[1][0];
  const oddIndex = values.findIndex(function (value) {
    return value === oddValue;
  });

  return {
    oddIndex,
    oddValue
  };
}

function getAlternateOddInfo(items, rule) {
  if (rule === "colors") {
    return getUniqueColorOddInfo(items);
  }

  return getUniqueOddInfo(items, function (item) {
    return getAlternateValue(item, rule);
  });
}

function getUniqueColorOddInfo(items) {
  const colorMap = {};

  items.forEach(function (item, index) {
    const uniqueColors = [...new Set((item.colors || []).map(function (color) {
      return String(color).toLowerCase();
    }))];

    uniqueColors.forEach(function (color) {
      if (!colorMap[color]) {
        colorMap[color] = [];
      }

      colorMap[color].push(index);
    });
  });

  const singleOccurrenceColors = Object.entries(colorMap).filter(function ([, indexes]) {
    return indexes.length === 1;
  });

  if (singleOccurrenceColors.length === 0) {
    return null;
  }

  const uniqueOddIndexes = [...new Set(singleOccurrenceColors.map(function ([, indexes]) {
    return indexes[0];
  }))];

  if (uniqueOddIndexes.length !== 1) {
    return null;
  }

  const oddIndex = uniqueOddIndexes[0];
  const matchingColorEntry = singleOccurrenceColors.find(function ([, indexes]) {
    return indexes[0] === oddIndex;
  });

  return {
    oddIndex,
    oddValue: matchingColorEntry[0]
  };
}

function getAlternateValue(item, rule) {
  if (rule === "direction") {
    return normalizeDirection(item.direction);
  }

  if (rule === "subject_count") {
    return item.subject_count ?? null;
  }

  if (rule === "flying") {
    return item.tags.includes("flying") ? "flying" : "not-flying";
  }

  if (rule === "age") {
    if (item.presentation === "young") {
      return "young";
    }

    if (item.presentation === "adult") {
      return "adult";
    }

    if (item.presentation === "both") {
      return "both";
    }

    return null;
  }

  return null;
}

function normalizeDirection(value) {
  if (!value) {
    return null;
  }

  if (value === "front" || value === "at us") {
    return "front";
  }

  if (value === "left") {
    return "left";
  }

  if (value === "right") {
    return "right";
  }

  if (value === "mixed") {
    return null;
  }

  return null;
}

function buildPrimaryReason(item) {
  return describeSubgroupItem(item);
}

function buildAlternateReason(rule, value) {
  if (rule === "colors") {
    return describeColor(value);
  }

  if (rule === "direction") {
    return describeDirection(value);
  }

  if (rule === "subject_count") {
    return describeSubjectCount(value);
  }

  if (rule === "flying") {
    return value === "flying" ? "a flying image" : "a non-flying image";
  }

  if (rule === "age") {
    if (value === "young") {
      return "a young subject";
    }

    if (value === "adult") {
      return "an adult subject";
    }

    return "mixed ages";
  }

  return "a different subject";
}

function describeSubgroupItem(item) {
  const count = Number(item.subject_count) || 1;
  const label = subgroupDisplayLabel(item.subgroup, count);

  if (count === 1) {
    return "a " + label;
  }

  return count + " " + label;
}

function subgroupDisplayLabel(subgroup, count) {
  const singularMap = {
    football: "football player",
    basketball: "basketball player",
    soccer: "soccer player",
    cat: "cat",
    dog: "dog",
    bird: "bird",
    plane: "plane",
    motorcycle: "motorcycle",
    car: "car",
    "car-truck": "truck"
  };

  const pluralMap = {
    football: "football players",
    basketball: "basketball players",
    soccer: "soccer players",
    cat: "cats",
    dog: "dogs",
    bird: "birds",
    plane: "planes",
    motorcycle: "motorcycles",
    car: "cars",
    "car-truck": "trucks"
  };

  return count === 1 ? singularMap[subgroup] : pluralMap[subgroup];
}

function describeDirection(value) {
  if (value === "front") {
    return "a subject facing you";
  }

  if (value === "left") {
    return "a left-facing subject";
  }

  if (value === "right") {
    return "a right-facing subject";
  }

  if (value === "mixed") {
    return "mixed directions";
  }

  return "a different direction";
}

function describeSubjectCount(value) {
  return String(value) + " visible subject" + (Number(value) === 1 ? "" : "s");
}

function describeColor(value) {
  if (value === "multiple") {
    return "multiple colors";
  }

  return "the color " + String(value).toLowerCase();
}

function buildFallbackMatrix(theme) {
  const items = pickRandomItems(getImagesByTheme(theme), 4);

  return {
    theme,
    items,
    primaryIndex: 0,
    alternateIndex: 1,
    primaryReason: "a different subject",
    alternateReason: "a different subject"
  };
}

function renderTiles(items) {
  matrixTiles.forEach(function (tile, index) {
    const item = items[index];

    tile.className = "matrix-tile";
    tile.disabled = false;
    tile.innerHTML = `<img class="tile-image" src="${item.src}" alt="${item.image_name}">`;

    tile.onclick = function () {
      handleTileClick(index);
    };
  });
}

function handleTileClick(clickedIndex) {
  if (!currentMatrix || completionSent) {
    return;
  }

  attemptCount += 1;

  matrixTiles.forEach(function (tile) {
    tile.disabled = true;
    tile.classList.add("locked");
  });

  let expectedIndex = currentMatrix.primaryIndex;
  let expectedReason = currentMatrix.primaryReason;

  if (clickedIndex === currentMatrix.primaryIndex) {
    expectedIndex = currentMatrix.alternateIndex;
    expectedReason = currentMatrix.alternateReason;
  } else if (clickedIndex === currentMatrix.alternateIndex) {
    expectedIndex = currentMatrix.primaryIndex;
    expectedReason = currentMatrix.primaryReason;
  }

  matrixTiles[clickedIndex].classList.add("picked-wrong");
  matrixTiles[expectedIndex].classList.add("expected-correct");

  if (attemptCount >= MAX_ATTEMPTS_BEFORE_SUCCESS) {
    showResponse("INCORRECT. However, the system has accepted your answer after manual review.");

    retryButton.textContent = "Continue";
    retryButton.dataset.action = "complete";
    retryButton.classList.remove("hidden");
    returnButton.classList.add("hidden");

    return;
  }

  showResponse("INCORRECT. Correct image not belonging contained: " + expectedReason + ".");
  retryButton.classList.remove("hidden");
  returnButton.classList.remove("hidden");
}

function showResponse(text) {
  responseBox.textContent = text;
}

function clearResponse() {
  responseBox.textContent = "";
}

function resetTileStates() {
  matrixTiles.forEach(function (tile) {
    tile.classList.remove("picked-wrong", "expected-correct", "locked");
    tile.disabled = false;
  });
}

function getImagesByTheme(theme) {
  return window.IMAGE_INVENTORY.filter(function (item) {
    return item.category === theme;
  });
}

function getNextTheme() {
  if (themeBag.length === 0) {
    themeBag = shuffleArray([...THEMES]);
  }

  return themeBag.shift();
}

function pickRandomItems(items, count) {
  const shuffled = shuffleArray([...items]);
  return shuffled.slice(0, count);
}

function shuffleArray(items) {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }

  return items;
}

function groupBy(items, key) {
  return items.reduce(function (acc, item) {
    const value = item[key];

    if (!acc[value]) {
      acc[value] = [];
    }

    acc[value].push(item);
    return acc;
  }, {});
}

function countValues(values) {
  return values.reduce(function (acc, value) {
    const key = String(value);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}