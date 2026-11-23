const colours = {
  white: "#ffffff",
  black: "#212529",

  blt: ["#1e3a8a", "#2563eb", "#0ea5e9", "#67e8f9"],
  byt5: ["#6b21a8", "#c84676", "#e36894", "#fcd34d"],

  tile_max: {
    blt: "#49a4ce",
    byt5: "#e36894"
  },
  tile_empty: "#f8f9fa",
  tile_space: "#eeeaef",

  heatmap_max: {
    blt: "#1e3a8a",
    byt5: "#c84676"
  },
  heat_empty: "#eeeeee",

  token: ["#b8c2f9", "#fcbfe1", "#f9e3c0"],
  token_bar: ["#0d6efd", "#6c757d"],

  toy: ["#fa206c", "#ffce2d"],

  hypothesis: {
    both: "#c1cbd4",
    diagonal: "#239648",
    window: "#e5426b",
    neither: "#ececf8f0",
    space: "#527ba5"
  }
};

const models = ["blt", "byt5"];

const model_labels = {
  blt: "BLT",
  byt5: "ByT5"
};

const layer_counts = {
  blt: 14,
  byt5: 12
};


const color_ramps = {
  blt: d3.interpolateRgbBasis(colours.blt),
  byt5: d3.interpolateRgbBasis(colours.byt5)
};

// A probe can inspect the current byte (0) or up to 15 bytes earlier.
const offsets = d3.range(-15, 1);

const example_text = "the strawberry";

// Coordinates are relative to the beginning of "strawberry":
//
//   t   h   e   _   s   t   r   a   w   b   e   r   r   y
//  -4  -3  -2  -1   0   1   2   3   4   5   6   7   8   9
//
// The example is ASCII, so character and UTF-8 byte positions coincide.

// Loaded asynchronously from data.json.
// Expected access pattern:
// data[model].words[byte_index][offset][0][layer_index]
let data;

// Shared state for the linked charts.
const state = {
  byte_index: 9,

  layer_by_model: {
    blt: 10,
    byt5: 9
  },

  // "all", "s" (same word), or "p" (previous word).
  offset_filter: "all",
  main_index: 0
};


function format_percent(value) {
  return `${Math.round(value * 100)}%`;
}

function get_probe_data(model, byte_index, offset) {
  return (data[model].words[byte_index] || {})[offset];
}

function is_same_word(byte_index, offset) {
  return byte_index + offset >= 0;
}

function get_visible_models() {
  return models
}

function get_average_accuracy(model, byte_index, layer_index, word_group) {
  const wants_same_word = word_group === "s";

  const accuracies = offsets
    .filter(offset => offset < 0 && is_same_word(byte_index, offset) === wants_same_word)
    .map(offset => get_probe_data(model, byte_index, offset))
    .filter(Boolean)
    .map(probe_data =>
      layer_index == null ? d3.mean(probe_data[0]) : probe_data[0][layer_index]);

  return accuracies.length ? d3.mean(accuracies) : null;
}

const tooltip = d3.select("#tip");

function show_tooltip(event, text) {
  tooltip
    .style("display", "block")
    .style("left", `${event.clientX + 12}px`)
    .style("top", `${event.clientY - 30}px`)
    .text(text);
}

function hide_tooltip() {
  tooltip.style("display", "none");
}

function select_byte(byte_index) {
  if (byte_index > 0) {
    state.byte_index = byte_index;
    draw();
  }
}

function set_layer(model, layer_index) {
  state.layer_by_model[model] = layer_index;
  draw();
}


// Heatmap
function draw_heatmap() {
  const container = d3.select("#heat").html("");

  get_visible_models().forEach(model => {
    const cell_width = 19;
    const cell_height = 19;
    const margin_left = 46;
    const margin_top = 24;

    const width = margin_left + 16 * cell_width + 4;
    const height = margin_top + 10 * cell_height + 58;

    const selected_layer = state.layer_by_model[model];

    const accuracy_color = d3.interpolateRgb(
      colours.white,
      colours.heatmap_max[model]
    );

    const svg = container
      .append("div")
      .attr("class", "col-md-6")
      .append("svg")
      .attr("class", "w-100")
      .attr("viewBox", `0 0 ${width} ${height}`);

    const plot = svg
      .append("g")
      .attr("transform", `translate(${margin_left},${margin_top})`);

    svg
      .append("text")
      .attr("class", "ttl")
      .attr("y", 13)
      .text(`${model_labels[model]} · layer ${selected_layer}`);

    d3.range(10).forEach(byte_index => {
      plot
        .append("text")
        .attr("class", byte_index === state.byte_index ? "sel" : "")
        .attr("x", -6)
        .attr("y", byte_index * cell_height + 13)
        .attr("text-anchor", "end")
        .text(`byte ${byte_index}`);

      offsets.forEach(offset => {
        const probe_data = get_probe_data(model, byte_index, offset);
        const accuracy = probe_data && probe_data[0][selected_layer];

        plot
          .append("rect")
          .attr("x", (offset + 15) * cell_width)
          .attr("y", byte_index * cell_height)
          .attr("width", cell_width - 1)
          .attr("height", cell_height - 1)
          .attr(
            "fill",
            probe_data ? accuracy_color(accuracy) : colours.heat_empty
          )
          .style("cursor", byte_index ? "pointer" : null)
          .on("mousemove", event => {
            const word_label = is_same_word(byte_index, offset)
              ? "same word"
              : "previous word";

            const message = probe_data
              ? `${model_labels[model]} · byte ${byte_index}, ` +
                `offset ${offset} (${word_label}): ` +
                format_percent(accuracy)
              : "space (not probed)";

            show_tooltip(event, message);
          })
          .on("mouseleave", hide_tooltip)
          .on("click", () => select_byte(byte_index));
      });

      // The word boundary shifts left as the current byte moves right.
      const boundary_x = (15 - byte_index) * cell_width - 0.5;

      plot
        .append("line")
        .attr("x1", boundary_x)
        .attr("x2", boundary_x)
        .attr("y1", byte_index * cell_height)
        .attr("y2", byte_index * cell_height + cell_height - 1)
        .attr("stroke", colours.black)
        .attr("stroke-width", 2)
        .attr("pointer-events", "none");
    });

    // Outline the row selected in the other lblacked charts.
    plot
      .append("rect")
      .attr("x", -1)
      .attr("y", state.byte_index * cell_height - 1)
      .attr("width", 16 * cell_width + 1)
      .attr("height", cell_height + 1)
      .attr("fill", "none")
      .attr("stroke", colours.black)
      .attr("pointer-events", "none");

    // Annotation: label the two sides of the word edge in the selected row, so
    // the chart emphasizes the same feature that the caption below describes.
    {
      const row = state.byte_index;
      const bracket_y = 10 * cell_height + 6;
      const sides = [
        {
          x0: 0,
          x1: (14 - row) * cell_width - 1,
          label: "previous word",
          value: get_average_accuracy(model, row, selected_layer, "p")
        },
        {
          x0: (15 - row) * cell_width,
          x1: 16 * cell_width - 1,
          label: "same word",
          value: get_average_accuracy(model, row, selected_layer, "s")
        }
      ];

      sides.forEach(side => {
        if (side.value == null || side.x1 <= side.x0) {
          return;
        }

        const is_narrow = side.x1 - side.x0 < 80;

        plot
          .append("path")
          .attr(
            "d",
            `M${side.x0},${bracket_y - 3}V${bracket_y}H${side.x1}V${bracket_y - 3}`
          )
          .attr("fill", "none")
          .attr("stroke", colours.black)
          .attr("stroke-width", 1.5);

        plot
          .append("text")
          .attr("x", is_narrow ? side.x1 : (side.x0 + side.x1) / 2)
          .attr("y", bracket_y + 13)
          .attr("text-anchor", is_narrow ? "end" : "middle")
          .style("font-weight", 700)
          .style("fill", colours.black)
          .text(`${side.label} · ${format_percent(side.value)}`);
      });
    }

    d3.range(-15, 1, 3).forEach(offset => {
      plot
        .append("text")
        .attr("x", (offset + 15) * cell_width + cell_width / 2)
        .attr("y", 10 * cell_height + 36)
        .attr("text-anchor", "middle")
        .text(offset === 0 ? "0" : `-${-offset}`);
    });

    plot
      .append("text")
      .attr("x", 8 * cell_width)
      .attr("y", 10 * cell_height + 52)
      .attr("text-anchor", "middle")
      .text("offset: how far back the probe looks");
  });
}


// bars
function draw_bars() {
  const container = d3.select("#bars").html("");

  get_visible_models().forEach(model => {
    const width = 380;
    const height = 274;

    const margin = {
      top: 48,
      right: 6,
      bottom: 36,
      left: 36
    };

    const inner_width = width - margin.left - margin.right;
    const inner_height = height - margin.top - margin.bottom;
    const selected_layer = state.layer_by_model[model];

    const byte_scale = d3
      .scaleBand(d3.range(1, 10), [0, inner_width])
      .padding(0.18);

    const group_scale = d3
      .scaleBand(["s", "p"], [0, byte_scale.bandwidth()])
      .padding(0.06);

    const accuracy_scale = d3.scaleLinear(
      [0, 1.15],
      [inner_height, 0]
    );

    const svg = container
      .append("div")
      .attr("class", "col-md-6")
      .append("svg")
      .attr("class", "w-100")
      .attr("viewBox", `0 0 ${width} ${height}`);

    const plot = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    svg
      .append("text")
      .attr("class", "ttl")
      .attr("y", 13)
      .text(`${model_labels[model]} · layer ${selected_layer}`);

    const legend_items = [
      ["same word", 0.05],
      ["previous word", 0.8]
    ];

    legend_items.forEach(([label, color_position], item_index) => {
      svg
        .append("rect")
        .attr("x", item_index * 100)
        .attr("y", 19)
        .attr("width", 10)
        .attr("height", 10)
        .attr("fill", color_ramps[model](color_position));

      svg
        .append("text")
        .attr("x", item_index * 100 + 14)
        .attr("y", 28)
        .text(label);
    });

    plot
      .append("g")
      .attr("class", "axis")
      .call(
        d3
          .axisLeft(accuracy_scale)
          .ticks(5)
          .tickFormat(d3.format(".0%"))
          .tickSize(-inner_width)
      )
      .selectAll("line")
      .attr("opacity", 0.3);

    d3.range(1, 10).forEach(byte_index => {
      plot
        .append("text")
        .attr("class", byte_index === state.byte_index ? "sel" : "")
        .attr(
          "x",
          byte_scale(byte_index) + byte_scale.bandwidth() / 2
        )
        .attr("y", inner_height + 16)
        .attr("text-anchor", "middle")
        .text(byte_index);

      ["s", "p"].forEach(word_group => {
        const accuracy = get_average_accuracy(
          model,
          byte_index,
          selected_layer,
          word_group
        );

        if (accuracy == null) {
          return;
        }

        plot
          .append("rect")
          .attr("x", byte_scale(byte_index) + group_scale(word_group))
          .attr("y", accuracy_scale(accuracy))
          .attr("width", group_scale.bandwidth())
          .attr("height", inner_height - accuracy_scale(accuracy))
          .attr(
            "fill",
            color_ramps[model](word_group === "s" ? 0.05 : 0.8)
          )
          .attr("opacity", byte_index === state.byte_index ? 1 : 0.5);
      });

      plot
        .append("rect")
        .attr("x", byte_scale(byte_index) - 4)
        .attr("width", byte_scale.bandwidth() + 8)
        .attr("height", inner_height)
        .attr("fill", "transparent")
        .style("cursor", "pointer")
        .on("mousemove", event => {
          const same_accuracy = get_average_accuracy(model, byte_index, selected_layer, "s");

          const previous_accuracy = get_average_accuracy(model, byte_index, selected_layer, "p");

          show_tooltip(
            event,
            `${model_labels[model]} · byte ${byte_index}: ` +
            `same word ${format_percent(same_accuracy)}, ` +
            `previous word ${format_percent(previous_accuracy)}`
          );
        })
        .on("mouseleave", hide_tooltip)
        .on("click", () => select_byte(byte_index));
    });

   // Annotate the selected pair while keeping the label inside the plot.
// Bracket the selected pair, using the reserved space above the bars.
{
  const selected_byte = state.byte_index;

  const same_accuracy = get_average_accuracy(
    model, selected_byte, selected_layer, "s"
  );

  const previous_accuracy = get_average_accuracy(
    model, selected_byte, selected_layer, "p"
  );

  if (same_accuracy != null && previous_accuracy != null) {
    const padding = 4;
    const label_gap = 5;

    const left =
      byte_scale(selected_byte) +
      group_scale("s") +
      group_scale.bandwidth() / 2;

    const right =
      byte_scale(selected_byte) +
      group_scale("p") +
      group_scale.bandwidth() / 2;

    const same_y = accuracy_scale(same_accuracy);
    const previous_y = accuracy_scale(previous_accuracy);
    const bracket_top = Math.min(same_y, previous_y) - 10;

    const center = (left + right) / 2;
    const gap = Math.round((same_accuracy - previous_accuracy) * 100);

    plot
      .append("path")
      .attr(
        "d",
        `M${left},${same_y - 2}` +
        `V${bracket_top}H${right}` +
        `V${previous_y - 2}`
      )
      .attr("fill", "none")
      .attr("stroke", colours.black)
      .attr("stroke-width", 1.5);

    const gap_label = plot
      .append("text")
      .attr("x", center)
      .attr("y", bracket_top - label_gap)
      .attr("text-anchor", "middle")
      .style("font-weight", 700)
      .style("fill", colours.black)
      .text(`${gap > 0 ? "+" : ""}${gap} points`);

    // Only adjust horizontally; preserve the space above the bracket.
    const label_box = gap_label.node().getBBox();

    const shift_x = Math.max(
      padding - label_box.x,
      Math.min(
        0,
        inner_width - padding - (label_box.x + label_box.width)
      )
    );

    gap_label.attr("transform", `translate(${shift_x},0)`);
  }
}
    plot
      .append("text")
      .attr("x", inner_width / 2)
      .attr("y", inner_height + 32)
      .attr("text-anchor", "middle")
      .text("probed byte");
  });
}

//line charts
function draw_lines() {
  const container = d3.select("#lines").html("");

  get_visible_models().forEach(model => {
    // The plot keeps its original inner width (334); extra room on the right
    // holds the brackets.
    const width = 472;
    const height = 300;

    const margin = {
      top: 22,
      right: 100,
      bottom: 36,
      left: 38
    };

    const inner_width = width - margin.left - margin.right;
    const inner_height = height - margin.top - margin.bottom;

    const layer_count = layer_counts[model];
    const selected_layer = state.layer_by_model[model];

    const layer_scale = d3.scaleLinear(
      [0, layer_count - 1],
      [0, inner_width]
    );

    const accuracy_scale = d3.scaleLinear(
      [0, 1],
      [inner_height, 0]
    );

    const svg = container
      .append("div")
      .attr("class", "col-md-6")
      .append("svg")
      .attr("class", "w-100")
      .attr("viewBox", `0 0 ${width} ${height}`);

    const plot = svg
      .append("g")
      .attr("transform", `translate(${margin.left},${margin.top})`);

    svg
      .append("text")
      .attr("class", "ttl")
      .attr("y", 13)
      .text(
        `${model_labels[model]} · byte ${state.byte_index} · ` +
        `layer ${selected_layer}`
      );

    plot
      .append("g")
      .attr("class", "axis")
      .attr("transform", `translate(0,${inner_height})`)
      .call(
        d3
          .axisBottom(layer_scale)
          .ticks(Math.min(layer_count, 7))
          .tickFormat(d3.format("d"))
      );

    plot
      .append("g")
      .attr("class", "axis")
      .call(
        d3
          .axisLeft(accuracy_scale)
          .ticks(5)
          .tickFormat(d3.format(".0%"))
          .tickSize(-inner_width)
      )
      .selectAll("line")
      .attr("opacity", 0.3);

    plot
      .append("text")
      .attr("x", inner_width / 2)
      .attr("y", inner_height + 32)
      .attr("text-anchor", "middle")
      .text(model === "blt" ? "decoder layer" : "encoder layer");

    function start_layer_drag(start_event) {
      start_event.preventDefault();

      const bounds = svg.node().getBoundingClientRect();

      function move_layer(event) {
        const plot_x =
          ((event.clientX - bounds.left) / bounds.width) * width -
          margin.left;

        const next_layer = Math.max(0,
          Math.min(
            layer_count - 1,
            Math.round(layer_scale.invert(plot_x))
          ));

        if (next_layer !== state.layer_by_model[model]) { set_layer(model, next_layer); }
      }

      function stop_layer_drag() {
        removeEventListener("pointermove", move_layer);
        removeEventListener("pointerup", stop_layer_drag);
      }

      move_layer(start_event);

      addEventListener("pointermove", move_layer);
      addEventListener("pointerup", stop_layer_drag);
    }

    plot
      .append("rect")
      .attr("width", inner_width)
      .attr("height", inner_height)
      .attr("fill", "transparent")
      .style("cursor", "ew-resize")
      .on("pointerdown", start_layer_drag);

    const line_generator = d3
      .line()
      .x((accuracy, layer_index) => layer_scale(layer_index))
      .y(accuracy => accuracy_scale(accuracy));

    const line_group = plot.append("g");

    const visible_offsets = offsets.filter(offset =>
      get_probe_data(model, state.byte_index, offset) &&
      (
        state.offset_filter === "all" ||
        is_same_word(state.byte_index, offset) ===
          (state.offset_filter === "s")
      )
    );

    // Visible strokes do not receive pointer events. Wider transparent strokes
    // below provide easier hover and drag targets.
    const line_paths = visible_offsets.map(offset =>
      line_group
        .append("path")
        .datum(offset)
        .attr(
          "d",
          line_generator(
            get_probe_data(model, state.byte_index, offset)[0]
          )
        )
        .attr("fill", "none")
        .attr("stroke", color_ramps[model](-offset / 15))
        .attr("stroke-width", 2)
        .attr(
          "stroke-dasharray",
          is_same_word(state.byte_index, offset) ? null : "5 3"
        )
        .attr("pointer-events", "none")
    );

    visible_offsets.forEach(offset => {
      line_group
        .append("path")
        .attr(
          "d",
          line_generator(
            get_probe_data(model, state.byte_index, offset)[0]
          )
        )
        .attr("fill", "none")
        .attr("stroke", "transparent")
        .attr("stroke-width", 10)
        .style("cursor", "pointer")
        .on("pointerdown", start_layer_drag)
        .on("mousemove", event => {
          line_paths.forEach(path => {
            const is_hovered = path.datum() === offset;

            path
              .attr("opacity", is_hovered ? 1 : 0.15)
              .attr("stroke-width", is_hovered ? 3.5 : 2);
          });

          const word_label = is_same_word(state.byte_index, offset)
            ? "same word"
            : "previous word";

          const accuracy = get_probe_data(
            model, state.byte_index, offset
          )[0][selected_layer];

          show_tooltip(
            event,
            `${model_labels[model]} · byte ${state.byte_index}, ` +
            `offset ${offset} (${word_label}), ` +
            `layer ${selected_layer}: ${format_percent(accuracy)}`
          );
        })
        .on("mouseleave", () => {
          line_paths.forEach(path => {
            path
              .attr("opacity", 1)
              .attr("stroke-width", 2);
          });

          hide_tooltip();
        });
    });

// Size each bracket to the actual line endpoints beside it.
// The displayed average still refers to the selected layer.
{
  const endpoint_layer = layer_count - 1;
  const bracket_x = inner_width + 10;
  const bracket_cap = 4;
  const label_x = bracket_x + 8;

  const groups = [
    { label: "same word", is_same: true, word_group: "s" },
    { label: "previous word", is_same: false, word_group: "p" }
  ]
    .map(group => {
      const endpoint_values = visible_offsets
        .filter(
          offset =>
            is_same_word(state.byte_index, offset) === group.is_same
        )
        .map(
          offset =>
            get_probe_data(model, state.byte_index, offset)[0][
              endpoint_layer
            ]
        )
        .filter(value => value != null && Number.isFinite(value));

      if (!endpoint_values.length) {
        return null;
      }

      // Match the exact vertical extent of the line endpoints.
      const top = accuracy_scale(d3.max(endpoint_values));
      const bottom = accuracy_scale(d3.min(endpoint_values));
      const center = (top + bottom) / 2;

      return {
        ...group,
        top,
        bottom,
        center,
        label_y: center - 2,
        average: get_average_accuracy(
          model,
          state.byte_index,
          selected_layer,
          group.word_group
        )
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.center - b.center);

  // Separate labels without changing either bracket's span.
  if (groups.length === 2 && groups[1].center - groups[0].center < 28) {
    const middle = (groups[0].center + groups[1].center) / 2;
    groups[0].label_y = middle - 16;
    groups[1].label_y = middle + 12;
  }

  groups.forEach(group => {
    plot
      .append("path")
      .attr(
        "d",
        `M${bracket_x - bracket_cap},${group.top}` +
        `H${bracket_x}` +
        `V${group.bottom}` +
        `H${bracket_x - bracket_cap}`
      )
      .attr("fill", "none")
      .attr("stroke", colours.black)
      .attr("stroke-width", 2) // Same thickness as the plotted lines.
      .attr("stroke-linejoin", "round")
      .attr("pointer-events", "none");

    const label = plot
      .append("text")
      .attr("x", label_x)
      .attr("y", group.label_y)
      .style("fill", colours.black)
      .style("font-size", "10px")
      .attr("pointer-events", "none");

    label
      .append("tspan")
      .attr("x", label_x)
      .style("font-weight", 700)
      .text(group.label);

    if (group.average != null) {
      label
        .append("tspan")
        .attr("x", label_x)
        .attr("dy", 11)
        .text(format_percent(group.average));
    }
  });
}

    // The vertical marker shows the shared selected layer.
    const layer_marker = plot
      .append("g")
      .style("cursor", "ew-resize")
      .on("pointerdown", start_layer_drag);

    layer_marker
      .append("rect")
      .attr("x", layer_scale(selected_layer) - 8)
      .attr("width", 16)
      .attr("height", inner_height)
      .attr("fill", "transparent");

    layer_marker
      .append("line")
      .attr("x1", layer_scale(selected_layer))
      .attr("x2", layer_scale(selected_layer))
      .attr("y2", inner_height)
      .attr("stroke", colours.black)
      .attr("stroke-width", 2);

    layer_marker
      .append("circle")
      .attr("cx", layer_scale(selected_layer))
      .attr("r", 6)
      .attr("fill", colours.black);

    visible_offsets.forEach(offset => {
      const accuracy = get_probe_data(
        model, state.byte_index, offset
      )[0][selected_layer];

      layer_marker
        .append("circle")
        .attr("cx", layer_scale(selected_layer))
        .attr("cy", accuracy_scale(accuracy))
        .attr("r", 3)
        .attr("fill", color_ramps[model](-offset / 15))
        .attr("stroke", colours.white);
    });
  });
}

function draw_model_anatomy() {
  const container = d3.select("#model-anatomy").html("");

  const width = 820;
  const height = 350;

  // This example is ASCII: each displayed letter is also one UTF-8 byte.
  const example_word = "strawberry";
  const selected_byte = 6; // “e”

  const column_start = 150;
  const column_gap = 43;
  const input_y = 286;

  // Display only a few layers to keep the schematic compact.
  const layer_rows = [
    { label: "Later layer", y: 46 },
    { label: "Middle layer", y: 124 },
    { label: "Earlier layer", y: 202 }
  ];

  const vector_width = 31;
  const vector_height = 20;

  const vector_color = d3.interpolateRgb(
    "#eff6ff",
    "#af7eff"
  );

  function byte_x(byte_index) {
    return column_start + byte_index * column_gap;
  }

  // Deterministic illustrative values; these are not model activations.
  function illustrative_value(layer_index, byte_index, dimension_index) {
    const seed =
      (layer_index + 1) * 17 +
      (byte_index + 1) * 11 +
      (dimension_index + 1) * 7;

    return Math.sin(seed * 1.37);
  }

  const svg = container
    .append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("role", "img")
    .attr("aria-labelledby", "model-anatomy-title model-anatomy-description")
    .style("display", "block")
    .style("width", "100%")
    .style("min-width", "720px")
    .style("font-family", "inherit")
    .style("font-size", "13px")
    .style("color", colours.black);

  svg
    .append("title")
    .attr("id", "model-anatomy-title")
    .text("Hidden representations inside a byte-level Transformer");

  svg
    .append("desc")
    .attr("id", "model-anatomy-description")
    .text(
      "The bytes of strawberry enter at the bottom and pass upward " +
      "through successive layers. Each byte has a vector at each layer. " +
      "The middle-layer vector for e is enlarged on the right, showing " +
      "six illustrative numerical dimensions."
    );

  const marker = svg
    .append("defs")
    .append("marker")
    .attr("id", "model-anatomy-arrow")
    .attr("viewBox", "0 0 10 10")
    .attr("refX", 8)
    .attr("refY", 5)
    .attr("markerWidth", 5)
    .attr("markerHeight", 5)
    .attr("orient", "auto");

  marker
    .append("path")
    .attr("d", "M0,0L10,5L0,10Z")
    .attr("fill", "#af7eff");

  // Highlight one byte's path without implying it is processed separately.
  svg
    .append("rect")
    .attr("x", byte_x(selected_byte) - 21)
    .attr("y", 25)
    .attr("width", 42)
    .attr("height", 276)
    .attr("rx", 10)
    .attr("fill", "#f2eaff");

  // Connections are schematic, not a diagram of individual attention heads.
  layer_rows.forEach((layer, layer_index) => {
    const source_y = layer_index === layer_rows.length - 1 ? input_y - 20 : layer_rows[layer_index + 1].y - 5;

    [...example_word].forEach((letter, byte_index) => {
      svg
        .append("line")
        .attr("x1", byte_x(byte_index))
        .attr("x2", byte_x(byte_index))
        .attr("y1", source_y)
        .attr("y2", layer.y + vector_height + 5)
        .attr("stroke", "#af7eff")
        .attr("stroke-width", 1.3)
        .attr("marker-end", "url(#model-anatomy-arrow)");
    });
  });

  layer_rows.forEach((layer, layer_index) => {
    svg
      .append("text")
      .attr("x", 12)
      .attr("y", layer.y + 14)
      .attr("fill", colours.black)
      .style("font-weight", 600)
      .text(layer.label);

    [...example_word].forEach((letter, byte_index) => {
      const vector = svg
        .append("g")
        .attr(
          "transform",
          `translate(${byte_x(byte_index) - vector_width / 2},${layer.y})`
        );

      // Six squares stand in for a much longer hidden vector.
      d3.range(6).forEach(dimension_index => {
        const value = illustrative_value(layer_index, byte_index,dimension_index);

        vector
          .append("rect")
          .attr("x", (dimension_index % 3) * 11)
          .attr("y", Math.floor(dimension_index / 3) * 11)
          .attr("width", 9)
          .attr("height", 9)
          .attr("rx", 1)
          .attr("fill", vector_color((value + 1) / 2));
      });

      if (layer_index === 1 && byte_index === selected_byte) {
        vector
          .append("rect")
          .attr("x", -4)
          .attr("y", -4)
          .attr("width", vector_width + 8)
          .attr("height", vector_height + 8)
          .attr("rx", 4)
          .attr("fill", "none")
          .attr("stroke", "#af7eff")
          .attr("stroke-width", 2);
      }
    });
  });

  // Input bytes.
  svg
    .append("text")
    .attr("x", 12)
    .attr("y", input_y + 5)
    .attr("fill", colours.black)
    .style("font-weight", 600)
    .text("Input bytes");

  [...example_word].forEach((letter, byte_index) => {
    svg
      .append("rect")
      .attr("x", byte_x(byte_index) - 15)
      .attr("y", input_y - 18)
      .attr("width", 30)
      .attr("height", 30)
      .attr("rx", 5)
      .attr(
        "fill",
        byte_index === selected_byte ? "#b389f5": "#f1f3f5"
      );

    svg
      .append("text")
      .attr("x", byte_x(byte_index))
      .attr("y", input_y + 3)
      .attr("text-anchor", "middle")
      .attr(
        "fill",
        byte_index === selected_byte ? colours.white : colours.black
      )
      .style("font-size", "17px")
      .text(letter);
  });

  // Zoom into the selected middle-layer representation.
  svg
    .append("path")
    .attr(
      "d",
      `M${byte_x(selected_byte) + 22},134H560V111H590`
    )
    .attr("fill", "none")
    .attr("stroke", "#af7eff")
    .attr("stroke-width", 1.5)
    .attr("stroke-dasharray", "4 3");

  const detail = svg
    .append("g")
    .attr("transform", "translate(590,65)");

  detail
    .append("rect")
    .attr("width", 220)
    .attr("height", 158)
    .attr("rx", 8)
    .attr("fill", "#f8fafc")
    .attr("stroke", "#cbd5e1");

  detail
    .append("text")
    .attr("x", 12)
    .attr("y", 24)
    .attr("fill", colours.black)
    .style("font-weight", 700)
    .text("One hidden representation");

  detail
    .append("text")
    .attr("x", 12)
    .attr("y", 43)
    .attr("fill", "#64748b")
    .text('For “e”, at this layer');

  d3.range(6).forEach(dimension_index => {
    const value = illustrative_value(1, selected_byte, dimension_index);
    const x = 12 + dimension_index * 33;

    detail
      .append("rect")
      .attr("x", x)
      .attr("y", 62)
      .attr("width", 30)
      .attr("height", 32)
      .attr("rx", 3)
      .attr("fill", vector_color((value + 1) / 2));

    detail
      .append("text")
      .attr("x", x + 15)
      .attr("y", 82)
      .attr("text-anchor", "middle")
      .attr("fill", colours.black)
      .style("font-size", "10px")
      .text(value.toFixed(1));
  });

  detail
    .append("path")
    .attr("d", "M12,100V106H42V100M27,106V118")
    .attr("fill", "none")
    .attr("stroke", colours.black);

  detail
    .append("text")
    .attr("x", 12)
    .attr("y", 136)
    .attr("fill", colours.black)
    .text("One dimension / “neuron”");

  svg
    .append("text")
    .attr("x", column_start - 15)
    .attr("y", 332)
    .attr("fill", "#64748b")
    .text("↑ Layers update each byte's vector using context.");
}

let main_timer = null;
function draw_main() {
  const container = d3.select("#main").html("");
  get_visible_models().forEach(model => {
    const row = container
      .append("div")
      .datum(model)
      .attr("class", "d-flex align-items-center gap-2 my-2");

    row
      .append("div")
      .attr("class", "fw-bold")
      .style("width", "44px")
      .style("color", color_ramps[model](0.1))
      .text(model_labels[model]);

    const cells = row
      .append("div")
      .attr("class", "hcells d-flex gap-1 flex-grow-1")
      .selectAll("div")
      .data(d3.range(-4, 10))
      .join("div")
      .attr(
        "class",
        "hc d-flex flex-column align-items-center justify-content-center border rounded"
      )
      .attr("role", position => position >= 0 ? "button" : null)
      .attr("data-t", position => position)
      .on("click", (event, position) => {
        if (position >= 0) {
          state.main_index = position;
          pause_main();
          paint_main();
        }
      });

    cells
      .append("div")
      .text(position =>
        position === -1 ? "_" : example_text[position + 4]
      );

    cells.append("small");
  });

  paint_main();
}

function paint_main() {
  const current_index = state.main_index;

  d3.selectAll("#main > div").each(function(model) {
    const selected_layer = state.layer_by_model[model];
    const accuracy_color = d3.interpolateRgb(
      colours.white,
      colours.tile_max[model]
    );

    d3.select(this)
      .selectAll(".hc")
      .each(function(position) {
        const offset = position - current_index;
        const cell = d3.select(this);

        const probe_data =
          position !== -1 && offset <= 0
            ? get_probe_data(model, current_index, offset)
            : null;

        const accuracy = probe_data ? probe_data[0][selected_layer] : null;

        const background = accuracy == null
          ? (position === -1 ? colours.tile_space : colours.tile_empty)
          : accuracy_color(accuracy);

        cell
          .style("background", background)
          .classed("border-dark border-2", position === current_index)
          .classed("fut", offset > 0)
          .style("transform", position === current_index ? "translateY(-6px)" : null);

        cell
          .select("small")
          .text(accuracy == null ? "" : format_percent(accuracy));
      });
  });

  const captions = get_visible_models().map(model => {
    const selected_layer = state.layer_by_model[model];

    const same_accuracy = current_index
      ? d3.mean(
          d3.range(0, current_index),
          position =>
            get_probe_data(
              model,
              current_index,
              position - current_index
            )[0][selected_layer]
        )
      : null;

    const previous_accuracy = d3.mean(
      [-2, -3, -4],
      position =>
        get_probe_data(
          model,
          current_index,
          position - current_index
        )[0][selected_layer]
    );

    return (
      `<b>${model_labels[model]}</b> reading ` +
      `“${example_text[current_index + 4]}”: ` +
      (same_accuracy == null
        ? "there are no earlier letters of “strawberry” yet, and " +
          `${format_percent(previous_accuracy)} of “the” is recovered.`
        : "earlier letters of “strawberry” are recovered " +
          `${format_percent(same_accuracy)} of the time, versus ` +
          `${format_percent(previous_accuracy)} for letters of “the”.`)
    );
  });

  d3.select("#hcap").html(captions.join("<br \>"));
}

function play_main() {
  clearInterval(main_timer);
  main_timer = setInterval(() => {
    state.main_index = (state.main_index + 1) % 10;
    paint_main();
  }, 1000);
  d3.select("#hplay").html("Pause").attr("active");
}

function pause_main() {
  clearInterval(main_timer);
  main_timer = null;
  d3.select("#hplay").html("Play").attr("active");
}

d3.select("#hplay").on("click", () => {
  if (main_timer) {
    pause_main();
  } else {
    play_main();
  }
});


function gradient_legend(start_color, end_color, label) {
  return (
    `<span class="me-3">` +
      `<i class="d-inline-block rounded-pill align-middle me-1" ` +
        `style="width:60px;height:10px;` +
        `background:linear-gradient(90deg,${start_color},${end_color})">` +
      `</i>${label}` +
    `</span>`
  );
}

function square_legend(css, label) {
  return (
    `<span class="me-3">` +
      `<i class="d-inline-block rounded align-middle me-1" ` +
        `style="width:12px;height:12px;${css}">` +
      `</i>${label}` +
    `</span>`
  );
}

function line_legend(is_dashed, label) {
  const dash_attribute = is_dashed
    ? ' stroke-dasharray="5 3"'
    : "";

  return (
    `<span class="me-3">` +
      `<svg width="26" height="8" class="align-middle me-1">` +
        `<line x1="0" x2="26" y1="4" y2="4" ` +
          `stroke="${colours.black}" stroke-width="2.5"` +
          `${dash_attribute}/>` +
      `</svg>${label}` +
    `</span>`
  );
}

function update_legends_and_captions() {
  // Overall same-word advantage, averaged across bytes and layers.
  models.forEach(model => {
    const same_accuracy = d3.mean(
      d3.range(1, 10),
      byte_index =>
        get_average_accuracy(model, byte_index, null, "s")
    );

    const previous_accuracy = d3.mean(
      d3.range(1, 10),
      byte_index =>
        get_average_accuracy(model, byte_index, null, "p")
    );

    d3.selectAll(`.gap-${model}`)
      .text(Math.round((same_accuracy - previous_accuracy) * 100));
  });

  const visible_models = get_visible_models();
  const byte_index = state.byte_index;

  const main_legend = visible_models
    .map(model =>
      gradient_legend(
        colours.white,
        colours.tile_max[model],
        `${model_labels[model]}: 0% to 100% recovered`
      )
    )
    .join("");

  d3.select("#key-main").html(
    main_legend +
    square_legend(
      `border:2px solid ${colours.black}`,
      "letter being read"
    ) +
    square_legend(
      "border:1px dashed #6c757d",
      "not read yet"
    ) +
    square_legend(
      `background:${colours.tile_space}`,
      "space, shown as _ (not probed)"
    )
  );

  const heatmap_legend = visible_models
    .map(model =>
      gradient_legend(
        colours.white,
        colours.heatmap_max[model],
        `${model_labels[model]}: 0% to 100% accuracy`
      )
    )
    .join("");

  d3.select("#key1").html(
    heatmap_legend +
    square_legend(
      `width:3px;background:${colours.black}`,
      "word edge"
    ) +
    square_legend(
      `background:${colours.heat_empty}`,
      "space (not probed)"
    )
  );

  const lines_legend = visible_models
    .map(model =>
      gradient_legend(
        color_ramps[model](0),
        color_ramps[model](1),
        `${model_labels[model]}: offset 0 to −15`
      )
    )
    .join("");

  d3.select("#key3").html(
    lines_legend +
    line_legend(false, "same word") +
    line_legend(true, "previous word")
  );

  function get_selected_statistics(model) {
    const selected_layer = state.layer_by_model[model];

    return {
      selected_layer,
      same_accuracy: get_average_accuracy(
        model, byte_index, selected_layer, "s"
      ),
      previous_accuracy: get_average_accuracy(
        model, byte_index, selected_layer, "p"
      )
    };
  }

  // Each caption names the feature its chart annotates, gives the values for
  // it, and then adds context that reinforces the message.
  const heatmap_caption = visible_models.map(model => {
    const {
      selected_layer,
      same_accuracy,
      previous_accuracy
    } = get_selected_statistics(model);

    if (same_accuracy == null) {
      return (
        `${model_labels[model]}, byte ${byte_index}: ` +
        "no earlier letters in its own word."
      );
    }

    return (
      `${model_labels[model]}, layer ${selected_layer}: in row ` +
      `${byte_index}, letters inside the word are recovered ` +
      `${format_percent(same_accuracy)} of the time on average, versus ` +
      `${format_percent(previous_accuracy)} for letters in the previous word.`
    );
  });

  d3.select("#c1").html(
    `<b>Here:</b> ${heatmap_caption.join(" ")} ` +
    "A model with no sense of words would give about the same value on " +
    "both sides of the tick."
  );

  const bars_caption = visible_models.map(model => {
    const {
      selected_layer,
      same_accuracy,
      previous_accuracy
    } = get_selected_statistics(model);

    const average_gap = d3.mean(
      d3.range(1, 10),
      other_byte =>
        get_average_accuracy(model, other_byte, selected_layer, "s") -
        get_average_accuracy(model, other_byte, selected_layer, "p")
    );

    const selected_gap = Math.round(
      (same_accuracy - previous_accuracy) * 100
    );

    return (
      `${model_labels[model]}, layer ${selected_layer}: byte ` +
      `${byte_index} is recovered ${format_percent(same_accuracy)} of the ` +
      `time inside its word and ${format_percent(previous_accuracy)} in the ` +
      `previous word, a gap of ${selected_gap} points, against an average ` +
      `gap of ${Math.round(average_gap * 100)} points across bytes 1–9.`
    );
  });

  d3.select("#c2").html(
    `<b>Here:</b> ${bars_caption.join(" ")} ` +
    "If a model ignored word boundaries, the two bars would be about the " +
    "same height."
  );

  const lines_caption = visible_models.map(model => {
    const {
      selected_layer,
      same_accuracy,
      previous_accuracy
    } = get_selected_statistics(model);

    if (same_accuracy == null) {
      return "";
    }

    return (
      `${model_labels[model]}, layer ${selected_layer}: the lines that look ` +
      `back inside the word average ${format_percent(same_accuracy)} here, ` +
      `versus ${format_percent(previous_accuracy)} for the lines that look ` +
      `back into the previous word.`
    );
  });

  d3.select("#c3").html(
    `<b>Here:</b> ${lines_caption.join(" ")} ` +
    "If a model ignored word boundaries, the two groups of lines would " +
    "sit at about the same height."
  );
}

function draw() {
  d3.select("#bsel")
    .selectAll("button")
    .classed("active", byte_index => byte_index === state.byte_index);

  models.forEach(model => {
    d3.select(`#f-${model}`)
      .property("value", state.layer_by_model[model]);

    d3.select(`#v-${model}`)
      .text(state.layer_by_model[model]);
  });

  d3.select("#vsel")
    .selectAll("button")
    .classed(
      "active",
      option => option[0] === state.offset_filter
    );

  models.forEach(model => {
    d3.selectAll(`.s-${model}`)
      .classed("d-none", !get_visible_models().includes(model));
  });

  draw_probe();
  draw_heatmap();
  draw_bars();
  draw_lines();
  update_legends_and_captions();
  paint_main();
}

d3.select("#bsel")
  .selectAll("button")
  .data(d3.range(1, 10))
  .join("button")
  .attr("class", "btn btn-outline-primary")
  .text(byte_index => byte_index)
  .on("click", (event, byte_index) => select_byte(byte_index));

models.forEach(model => {
  d3.select(`#f-${model}`).on("input", event => {
    set_layer(model, +event.target.value);
  });
});


d3.select("#vsel")
  .selectAll("button")
  .data([
    ["all", "All"],
    ["s", "Same word"],
    ["p", "Previous word"]
  ])
  .join("button")
  .attr("class", "btn btn-outline-primary")
  .text(option => option[1])
  .on("click", (event, option) => {
    state.offset_filter = option[0];
    draw();
  });

d3.select("#chips").html(
  models.map(model => {
    const gradient_colours = [0, 0.33, 0.66, 1]
      .map(position => color_ramps[model](position))
      .join(",");

    return (
      `<span>` +
        `<i class="d-inline-block rounded-pill me-1" ` +
          `style="width:44px;height:10px;` +
          `background:linear-gradient(90deg,${gradient_colours})">` +
        `</i>${model_labels[model]}` +
      `</span>`
    );
  }).join(" &nbsp; ")
);

const probe_state = {
  byte_index: 6,
  distance: 3
};

// generated using AI
function hash_value(...values) {
  const weighted_sum = values.reduce((sum, value, index) => sum + value * (12.9898 + 7.3 * index), 0);
  const result = Math.sin(weighted_sum) * 43758.5453;
  return result - Math.floor(result);
}

function sync_probe_controls() {
  d3.select("#toy-slider")
    .attr("max", probe_state.byte_index + 4)
    .property("value", probe_state.distance);
}

d3.select("#toy-slider").on("input", event => {
  probe_state.distance = +event.target.value;
  draw_probe();
});

function draw_probe() {
  const byte_index = probe_state.byte_index;
  const distance = probe_state.distance;
  const target_position = byte_index - distance;

  const container = d3.select("#pr-m").html("");

  d3.select("#let-being-red")
    .selectAll("button")
    .data(d3.range(-4, 10))
    .join("button")
    .attr("class", position => {
      const button_class = position === byte_index
        ? "btn-primary"
        : position === target_position
          ? "btn-warning"
          : position < 0 ? "btn-secondary" 
          : "btn-outline-secondary";

      return `btn ${button_class}`;
    })
    // .attr("class", position => {position < 0 ? "btn-secondary" : "btn"})
    .attr("disabled", position => position < 0 ? "" : null)
    .attr("title", position =>
      position < 0
        ? "Not a letter that can be read here"
        : "Read this letter"
    )
    .text(position =>
      position === -1 ? "_" : example_text[position + 4]
    )
    .on("click", (event, position) => {
      if (position >= 0) {
        probe_state.byte_index = position;
        probe_state.distance = Math.min(probe_state.distance, probe_state.byte_index + 4);
        sync_probe_controls();
        draw_probe();
      }
    });

  d3.select("#toy-look-back")
    .text(distance === 0 ? "0 (itself)" : distance);

  get_visible_models().forEach(model => {
    const layer_count = layer_counts[model];
    const selected_layer = state.layer_by_model[model];

    const width = 380;
    const height = layer_count * 17 + 40;

    const probe_data = target_position === -1
      ? null
      : get_probe_data(model, byte_index, -distance);

    const model_seed = model === "blt" ? 1 : 2;

    const vector_color = d3.interpolateRgb(
      colours.white,
      colours.tile_max[model]
    );

    function layer_y(layer_index) {
      return 24 + (layer_count - 1 - layer_index) * 17;
    }

    const svg = container
      .append("div")
      .attr("class", "col-md-6")
      .append("svg")
      .attr("class", "w-100")
      .attr("viewBox", `0 0 ${width} ${height}`);

    svg
      .append("text")
      .attr("class", "ttl")
      .attr("y", 13)
      .text(model_labels[model]);

    d3.range(layer_count).forEach(layer_index => {
      const is_selected = layer_index === selected_layer;

      const layer_row = svg
        .append("g")
        .style("cursor", "pointer")
        .on("click", () => set_layer(model, layer_index));

      layer_row
        .append("rect")
        .attr("x", 8)
        .attr("y", layer_y(layer_index))
        .attr("width", 64)
        .attr("height", 14)
        .attr("rx", 3)
        .attr(
          "fill",
          is_selected ? colours.tile_max[model] : "#f1f3f5"
        );


      layer_row
        .append("text")
        .attr("x", 40)
        .attr("y", layer_y(layer_index) + 11)
        .attr("text-anchor", "middle")
        .style("fill", is_selected ? colours.black : null)
        .style("font-weight", is_selected ? 700 : null)
        .text(layer_index);
    });

    svg
      .append("text")
      .attr("x", 8)
      .attr("y", height - 4)
      .text("↑ bytes go in here");

    svg
      .append("path")
      .attr("d", `M72,${layer_y(selected_layer) + 7}H100V44`)
      .attr("fill", "none")
      .attr("stroke", colours.black)
      .attr("stroke-dasharray", "3 3");

    const diagram = svg
      .append("g")
      .attr("transform", "translate(110,0)");

    diagram
      .append("text")
      .attr("y", 22)
      .text(
        `numbers for “${example_text[byte_index + 4]}” ` +
        `at layer ${selected_layer}`
      );

    d3.range(32).forEach(component_index => {
      diagram
        .append("rect")
        .attr("x", (component_index % 16) * 15)
        .attr("y", 30 + Math.floor(component_index / 16) * 15)
        .attr("width", 13)
        .attr("height", 13)
        .attr("rx", 2)
        .attr("fill", vector_color(hash_value(model_seed, byte_index, selected_layer, component_index)))
        .attr("stroke", colours.heat_empty);
    });

    diagram
      .append("text")
      .attr("y", 74)
      .text("made-up numbers, for illustration");

    diagram
      .append("path")
      .attr("d", "M120,82V100m-4,-4l4,4l4,-4")
      .attr("fill", "none")
      .attr("stroke", colours.black);

    diagram
      .append("rect")
      .attr("x", 40)
      .attr("y", 104)
      .attr("width", 160)
      .attr("height", 44)
      .attr("rx", 6)
      .attr("fill", colours.white)
      .attr("stroke", colours.black);

    diagram
      .append("text")
      .attr("x", 120)
      .attr("y", 123)
      .attr("text-anchor", "middle")
      .style("font-weight", 700)
      .style("fill", colours.black)
      .text("linear probe");

    diagram
      .append("text")
      .attr("x", 120)
      .attr("y", 139)
      .attr("text-anchor", "middle")
      .text("one weighted sum per letter");

    diagram
      .append("path")
      .attr("d", "M120,148V168m-4,-4l4,4l4,-4")
      .attr("fill", "none")
      .attr("stroke", colours.black);

    diagram
      .append("text")
      .attr("y", 188)
      .text(distance === 0 ? "Asked: which letter is this?" : `Asked: which letter was ${distance} back?`);

    if (probe_data) {
      const accuracy = probe_data[0][selected_layer];

      diagram
        .append("text")
        .attr("y", 224)
        .style("font-size", "28px")
        .style("font-weight", 700)
        .style("fill", colours.black)
        .text(example_text[target_position + 4]);

      diagram
        .append("rect")
        .attr("x", 50)
        .attr("y", 206)
        .attr("width", 190)
        .attr("height", 12)
        .attr("fill", "#f1f3f5");

      diagram
        .append("rect")
        .attr("x", 50)
        .attr("y", 206)
        .attr("width", 190 * accuracy)
        .attr("height", 12)
        .attr("fill", color_ramps[model](0.3));

      diagram
        .append("text")
        .attr("x", 50)
        .attr("y", 236)
        .text(
          `Right ${format_percent(accuracy)} of the time ` +
          "across all test words"
        );
    } else {
      diagram
        .append("text")
        .attr("y", 212)
        .text("That is the space, which is not probed.");
    }
  });
}



// At the beginning, the two classes form an XOR-like arrangement.
// At the end, the classes are separated mostly along the x-axis.
// generated using AI as an example based on the findings of the study.
const toy_points = d3.range(40).map(point_index => {
  const class_index = point_index % 2;

  // Alternating colours around a ring are difficult to separate linearly.
  const angle = (point_index / 40) * 2 * Math.PI;
  const radius = 1.65;

  // Noise is used only for the final, separated clusters.
  const x_noise = (hash_value(point_index, 2) - 0.5) * 0.7;
  const y_noise = (hash_value(point_index, 4) - 0.5) * 2.4;

  return {
    class_index,
    start_x: Math.cos(angle) * radius,
    start_y: Math.sin(angle) * radius,
    end_x: (class_index ? 1.4 : -1.4) + x_noise,
    end_y: y_noise
  };
});

d3.select("#tl").on("input", draw_toy);

function draw_toy() {
  const selected_layer = +d3.select("#tl").property("value");
  const progress = selected_layer / 6;
  // const layer_fraction = selected_layer / 6;
  // const progress = Math.pow(layer_fraction, 4);


  const width = 380;
  const height = 330;
  const margin = 20;

  const x_scale = d3.scaleLinear(
    [-2.5, 2.5],
    [margin, width - margin]
  );

  const y_scale = d3.scaleLinear(
    [-2.5, 2.5],
    [height - 50, margin]
  );

  d3.select("#tlv").text(selected_layer);

  const points = toy_points.map(point => ({
    class_index: point.class_index,
    x: point.start_x + (point.end_x - point.start_x) * progress,
    y: point.start_y + (point.end_y - point.start_y) * progress
  }));

  let best_split = {
    correct_count: 0
  };

  for (let angle = 0; angle < 180; angle += 4) {
    const cosine = Math.cos(angle * Math.PI / 180);
    const sine = Math.sin(angle * Math.PI / 180);

    const projections = points
      .map(point => ({
        value: point.x * cosine + point.y * sine,
        class_index: point.class_index
      }))
      .sort((first, second) => first.value - second.value);

    for (
      let split_index = 0;
      split_index <= projections.length;
      split_index++
    ) {
      let threshold;

      if (split_index === 0) {
        threshold = projections[0].value - 1;
      } else if (split_index < projections.length) {
        threshold = (
          projections[split_index - 1].value +
          projections[split_index].value
        ) / 2;
      } else {
        threshold = projections[split_index - 1].value + 1;
      }

      const forward_correct = projections.filter(point =>
        (point.value > threshold) === (point.class_index === 1)
      ).length;

      const correct_count = Math.max(
        forward_correct,
        projections.length - forward_correct
      );

      if (correct_count > best_split.correct_count) {
        best_split = {
          correct_count,
          cosine,
          sine,
          threshold
        };
      }
    }
  }

  const svg = d3.select("#toy")
    .html("")
    .append("svg")
    .attr("class", "w-100")
    .attr("viewBox", `0 0 ${width} ${height}`);

  // A point on the decision boundary along its normal vector.
  const center_x = best_split.threshold * best_split.cosine;
  const center_y = best_split.threshold * best_split.sine;

  svg
    .append("clipPath")
    .attr("id", "tclip")
    .append("rect")
    .attr("x", margin)
    .attr("y", margin)
    .attr("width", width - 2 * margin)
    .attr("height", height - 50 - margin);

  svg
    .append("rect")
    .attr("x", margin)
    .attr("y", margin)
    .attr("width", width - 2 * margin)
    .attr("height", height - 50 - margin)
    .attr("fill", "none")
    .attr("stroke", "#dee2e6");

  svg
    .append("line")
    .attr("clip-path", "url(#tclip)")
    .attr("x1", x_scale(center_x + 4 * best_split.sine))
    .attr("y1", y_scale(center_y - 4 * best_split.cosine))
    .attr("x2", x_scale(center_x - 4 * best_split.sine))
    .attr("y2", y_scale(center_y + 4 * best_split.cosine))
    .attr("stroke", colours.black)
    .attr("stroke-width", 2)
    .attr("stroke-dasharray", "6 4");

  svg
    .append("g")
    .selectAll("circle")
    .data(points)
    .join("circle")
    .attr("cx", point => x_scale(point.x))
    .attr("cy", point => y_scale(point.y))
    .attr("r", 5)
    .attr("fill", point => colours.toy[point.class_index])
    .attr("stroke", colours.white);

  const accuracy = Math.round(
    100 * best_split.correct_count / points.length
  );

  svg
    .append("text")
    .attr("x", margin)
    .attr("y", height - 24)
    .style("font-size", "14px")
    .style("font-weight", 700)
    .style("fill", colours.black)
    .text(`Best straight-line probe: ${accuracy}% correct`);

  svg
    .append("text")
    .attr("x", margin)
    .attr("y", height - 8)
    .text("toy data: each dot is one example squashed to two numbers");
}
const length_state = {window_size: 4};

d3.select("#lk").on("input", event => {
  length_state.window_size = +event.target.value;
  draw_length_demo();
});

function draw_length_key() {
  const legend_items = [
    ["both", "recoverable under either explanation"],
    [
      "diagonal",
      "same word but beyond the window: only a word-aware model recovers it"
    ],
    [
      "window",
      "previous word but inside the window: only a window-only model recovers it"
    ],
    ["neither", "recoverable under neither"],
    ["space", "space before word: recoverable under either explanation"]
  ];

  d3.select("#len-key").html(
    legend_items.map(([category, label]) =>
      `<span class="me-3 d-inline-block">` +
        `<i class="d-inline-block rounded align-middle me-1" ` +
          `style="width:12px;height:12px;` +
          `background:${colours.hypothesis[category]}">` +
        `</i>${label}` +
      `</span>`
    ).join("")
  );
}

function draw_length_demo() {
  const window_size = length_state.window_size;
  const container = d3.select("#len").html("");
  const column_count = 13;
  const diagnostic_counts = {};

  d3.select("#lkv").text(window_size);

  [5, 10].forEach(word_length => {
    const cell_width = 20;
    const row_height = 18;
    const margin_left = 52;
    const margin_top = 26;

    const width = margin_left + column_count * cell_width + 6;
    const height = margin_top + word_length * row_height + 30;

    const svg = container
      .append("div")
      .attr("class", "col-md-6")
      .append("svg")
      .attr("class", "w-100")
      .attr("viewBox", `0 0 ${width} ${height}`);

    const plot = svg.append("g").attr("transform", `translate(${margin_left},${margin_top})`);

    svg
      .append("text")
      .attr("class", "ttl")
      .attr("y", 13)
      .text(`${word_length}-letter words`);

    diagnostic_counts[word_length] = 0;

    d3.range(word_length).forEach(byte_index => {
      plot
        .append("text")
        .attr("x", -6)
        .attr("y", byte_index * row_height + 13)
        .attr("text-anchor", "end")
        .text(`byte ${byte_index}`);

      d3.range(column_count).forEach(column_index => {
        const offset = column_index - 12;

        const is_space = offset === -(byte_index + 1);
        const same_word = is_same_word(byte_index, offset);
        const inside_window = -offset <= window_size;

        let category;

        if (is_space) {
          category = "space";
        } else if (same_word && inside_window) {
          category = "both";
        } else if (same_word) {
          category = "diagonal";
        } else if (inside_window) {
          category = "window";
        } else {
          category = "neither";
        }

        // These cells distinguish word-aware recovery from window-only recovery.
        if (category === "diagonal") {
          diagnostic_counts[word_length]++;
        }

        plot
          .append("rect")
          .attr("x", column_index * cell_width)
          .attr("y", byte_index * row_height)
          .attr("width", cell_width - 1)
          .attr("height", row_height - 1)
          .attr("fill", colours.hypothesis[category])
          .on("mousemove", event => {
            const word_label = is_space
              ? "space"
              : same_word
                ? "same word"
                : "previous word";

            show_tooltip(
              event,
              `byte ${byte_index}, ${-offset} back: ${word_label}; ` +
              `${inside_window ? "inside" : "beyond"} ` +
              `a ${window_size}-byte window`
            );
          })
          .on("mouseleave", hide_tooltip);
      });
    });

    d3.range(-12, 1, 3).forEach(offset => {
      plot
        .append("text")
        .attr("x", (offset + 12) * cell_width + cell_width / 2)
        .attr("y", word_length * row_height + 14)
        .attr("text-anchor", "middle")
        .text(offset === 0 ? "0" : `−${-offset}`);
    });

    plot
      .append("text")
      .attr("x", 6.5 * cell_width)
      .attr("y", word_length * row_height + 27)
      .attr("text-anchor", "middle")
      .text("offset: how far back");
  });

  const extra_explanation = diagnostic_counts[5] === 0
    ? (
        "With 5-letter words there are none, so a window-only " +
        "model and a word-aware model would look the same on " +
        "every same-word letter."
      )
    : "";

  d3.select("#len-r").html(
    `<b>Here:</b> With a ${window_size}-byte window, ` +
    `same-word cells beyond the window number ` +
    `${diagnostic_counts[5]} in 5-letter words and ` +
    `${diagnostic_counts[10]} in 10-letter words. ` +
    extra_explanation
  );
}


const toy_token_ranges = [[0, 3], [3, 9], [9, 14]];

function draw_token_demo() {
  const container = d3.select("#tok").html("");
  const bytes = [...new TextEncoder().encode(example_text)];

  function get_token_group(character_index) {
    return toy_token_ranges.findIndex(
      ([start, end]) => character_index >= start && character_index < end
    );
  }

  function highlight_group(group_index) {
    container
      .selectAll(".tk")
      .classed("border-dark border-2", function() {
        return +this.dataset.g === group_index;
      });
  }

  function append_row(label) {
    const row = container
      .append("div")
      .attr("class", "d-flex align-items-center gap-2 my-2");

    row
      .append("div")
      .attr("class", "small text-secondary")
      .style("width", "110px")
      .text(label);

    return row
      .append("div")
      .attr("class", "d-flex gap-1 flex-wrap");
  }

  function append_chip(row, group_index, top_label, bottom_label) {
    return row
      .append("div")
      .attr("class", "tk border rounded text-center px-2")
      .attr("data-g", group_index)
      .style("min-width", "2rem")
      .style("background", colours.token[group_index % colours.token.length])
      .on("mouseenter", () => highlight_group(group_index))
      .on("mouseleave", () => highlight_group(-1))
      .html(
        `<div>${top_label}</div>` +
        `<div class="small text-secondary">${bottom_label}</div>`
      );
  }

  const token_row = append_row("Tokenizer (toy)");

  toy_token_ranges.forEach(([start, end], group_index) => {
    append_chip(token_row, group_index, example_text.slice(start, end).replace(/ /g, "_"),`${end - start} characters`);
  });

  const byte_row = append_row("Bytes");

  // This character-to-byte alignment is valid for the ASCII example text.
  [...example_text].forEach((character, character_index) => {
    append_chip(
      byte_row,
      get_token_group(character_index),
      character === " " ? "_" : character,
      bytes[character_index]
    );
  });
}


// real tokenization from mt5-Small
// the model is the one that matches Byt5-Small

function draw_real_token_examples(token_data) {
  const container = d3.select("#tok-real").html("");

  container
    .append("h3")
    .attr("class", "h4 mt-4")
    .text(`How ${token_data.model} splits real text`);
  
  container.append("p")
  .html('Google\'s <strong>mT5-Small</strong> model (<a href="https://huggingface.co/google/mt5-small" target="_blank" rel="noopener noreferrer">link</a>) is the token-level equivalent of the byte-level ByT5-Small model that we probe.')

  container
    .append("p")
    .attr("class", "small text-secondary")
    .text(
      "Spaces are shown as underscores, as above. Tokens that belong " +
      "to the same space-separated word share a box and a colour, " +
      "so a word split across several tokens shows up as a box with " +
      "dividers. The mT5 tokenizer actually writes the space marker " +
      "as a special ▁ symbol, which we show as a plain underscore."
    );

  const max_byte_count = d3.max(
    token_data.examples,
    example => new TextEncoder().encode(example.text).length
  );

  token_data.examples.forEach(example => {
    const raw_tokens = example.tokens || example.pieces;
    const pieces = raw_tokens.map(piece => piece.replace(/▁/g, "_"));
    const word_groups = [];

    // A leading space marker starts a new word group.
    // Pieces without one continue the current group.
    pieces.forEach(piece => {
      if (piece[0] === "_" || !word_groups.length) {
        word_groups.push([piece]);
      } else {
        word_groups[word_groups.length - 1].push(piece);
      }
    });

    const byte_count = new TextEncoder().encode(example.text).length;

    const whole_word_count = word_groups.filter(word => word.length === 1).length;

    const card = container.append("div").attr("class", "border rounded p-3 my-3");

    card.append("div").attr("class", "mb-2").text(example.text);

    const token_row = card.append("div").attr("class", "d-flex flex-wrap gap-1");

    word_groups.forEach((word, word_index) => {
      const word_box = token_row
        .append("div")
        .attr("class", "d-inline-flex border rounded overflow-hidden")
        .style("background", colours.token[word_index % 3]);

      word.forEach((piece, piece_index) => {
        word_box
          .append("div")
          .attr("class",`px-2${piece_index ? " border-start border-dark" : ""}`)
          .text(piece);
      });
    });

    card
      .append("div")
      .attr("class", "small text-secondary mt-2")
      .text(
        `${word_groups.length} space-separated words: ` +
        `${whole_word_count} stay whole and ` +
        `${word_groups.length - whole_word_count} ` +
        "are split into several tokens."
      );
    const count_rows = [
      ["tokens", raw_tokens.length, colours.token_bar[0]],
      ["bytes", byte_count, colours.token_bar[1]]
    ];

    count_rows.forEach(([label, count, color]) => {
      const row = card.append("div").attr("class", "d-flex align-items-center gap-2 small");

      row.append("div").style("width", "56px").text(label);

      row
        .append("div")
        .attr("class", "progress flex-grow-1")
        .style("height", "8px")
        .append("div")
        .attr("class", "progress-bar")
        .style("width", `${100 * count / max_byte_count}%`)
        .style("background", color);

      row.append("div").style("width", "36px").text(count);
    });
  });
}

// Missing or empty optional tokenizer data simply leaves this section hidden.
fetch("tokens.json")
  .then(response => response.ok ? response.json() : null)
  .then(token_data => {
    if (
      token_data &&
      token_data.examples &&
      token_data.examples.length
    ) {
      draw_real_token_examples(token_data);
    }
  })
  .catch(() => {});



function start() {
  draw_token_demo();
  sync_probe_controls();
  draw_toy();
  draw_length_demo();
  draw_length_key();
  draw_main();
  draw_model_anatomy();
  draw();

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    pause_main();
  } else {
    play_main();
  }
}

// Data-dependent charts must wait until the main JSON file has loaded.
fetch("data.json")
  .then(response => response.json())
  .then(loaded_data => {
    data = loaded_data;
    start();
  })
  .catch(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<p style="padding:20px">' +
        "Could not load data.json. Serve this folder over http " +
        "(for example run <code>python3 -m http.server</code> " +
        "and open http://localhost:8000)." +
      "</p>"
    );
  });