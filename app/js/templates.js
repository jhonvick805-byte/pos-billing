/* templates.js — template access, special-field rendering for billing,
   template switching mechanics (design §7): switching changes fields /
   labels / slip only; it NEVER deletes products, bills or khata data and
   NEVER re-loads seed items over existing products. */
(function () {
  function current() { return SP.store.template(SP.store.settings().template_id || 'kiryana'); }
  function lang() { return SP.store.settings().language || 'roman'; }
  function label(obj, keyRoman, keyUrdu) {
    return lang() === 'urdu' ? (obj[keyUrdu] || obj[keyRoman]) : obj[keyRoman];
  }
  function templateName(t) { return lang() === 'urdu' ? (t.name_urdu || t.name_roman) : t.name_roman; }

  // Render a template's special fields as form controls inside a container.
  // values: previously entered values (held bills). Returns nothing; reads
  // via collectSpecialFields(container).
  function renderSpecialFields(container, values) {
    var t = current();
    values = values || {};
    if (!t.special_fields || !t.special_fields.length) { container.innerHTML = ''; container.style.display = 'none'; return; }
    var html = '<div class="special-title">' + SP.store.esc(label(t, 'name_roman', 'name_urdu')) + ' — khaas fields</div>';
    t.special_fields.forEach(function (f) {
      var val = values[f.key] !== undefined ? values[f.key] : '';
      var lab = SP.store.esc(label(f, 'label_roman', 'label_urdu'));
      if (f.type === 'auto-token') {
        html += '<div class="field"><span>' + lab + '</span><div class="token-auto" data-sf="' + f.key + '">' + SP.store.esc(values[f.key] || '—') + '</div></div>';
      } else if (f.type === 'select') {
        html += '<div class="field"><span>' + lab + '</span><select data-sf="' + f.key + '">' +
          (f.options || []).map(function (o) { return '<option value="' + SP.store.esc(o) + '"' + (String(val) === String(o) ? ' selected' : '') + '>' + SP.store.esc(o) + '</option>'; }).join('') +
          '</select></div>';
      } else if (f.type === 'date') {
        html += '<div class="field"><span>' + lab + '</span><input type="date" data-sf="' + f.key + '" value="' + SP.store.esc(val) + '"></div>';
      } else if (f.type === 'number') {
        html += '<div class="field"><span>' + lab + '</span><input type="number" min="0" step="1" inputmode="numeric" data-sf="' + f.key + '" value="' + SP.store.esc(val) + '" placeholder="' + SP.store.esc(f.placeholder || '') + '"></div>';
      } else if (f.type === 'checkbox') {
        html += '<label class="check"><input type="checkbox" data-sf="' + f.key + '"' + (val ? ' checked' : '') + '> ' + lab + '</label>';
      } else if (f.type === 'measurements') {
        var m = val || {};
        html += '<div class="field measurements"><span>' + lab + '</span><div class="measure-grid">' +
          ['chest', 'waist', 'length', 'sleeve', 'shoulder'].map(function (k) {
            return '<label>' + k + '<input type="number" min="0" step="0.5" data-sf-m="' + k + '" value="' + SP.store.esc(m[k] || '') + '"></label>';
          }).join('') + '</div><small class="muted">Inch mein — full naap delivery slip par print hoga.</small></div>';
      } else {
        html += '<div class="field"><span>' + lab + '</span><input type="text" data-sf="' + f.key + '" value="' + SP.store.esc(val) + '" placeholder="' + SP.store.esc(f.placeholder || '') + '"></div>';
      }
    });
    container.innerHTML = html;
    container.style.display = '';
  }
  function collectSpecialFields(container) {
    var out = {};
    if (!container) return out;
    container.querySelectorAll('[data-sf]').forEach(function (el) {
      if (el.type === 'checkbox') out[el.getAttribute('data-sf')] = el.checked;
      else if (el.type === 'number') out[el.getAttribute('data-sf')] = el.value === '' ? '' : Number(el.value);
      else out[el.getAttribute('data-sf')] = el.value;
    });
    var m = {};
    container.querySelectorAll('[data-sf-m]').forEach(function (el) { if (el.value !== '') m[el.getAttribute('data-sf-m')] = el.value; });
    if (Object.keys(m).length) out.measurements = m;
    return out;
  }
  // Per-line variant (size/colour/shade) for garments / footwear / cosmetics.
  function lineVariantField(line, onChange) {
    var t = current();
    if (!t.line_variant) return '';
    return '<input class="line-variant" type="text" placeholder="' + SP.store.esc(label(t.line_variant, 'label_roman', 'label_urdu')) + '" value="' + SP.store.esc(line.variant || '') + '" data-line-variant>';
  }
  // Per-line service type (dry clean) / unit selector (kiryana, bakery, pharmacy).
  function lineUnitOptions(line) {
    var t = current();
    var opts = t.unit_options || ['pc'];
    if (t.unit_selector) {
      return '<select class="line-unit" data-line-unit>' + opts.map(function (o) {
        return '<option value="' + SP.store.esc(o) + '"' + (line.unit === o ? ' selected' : '') + '>' + SP.store.esc(o) + '</option>';
      }).join('') + '</select>';
    }
    return '<span class="line-unit-text">' + SP.store.esc(line.unit || '') + '</span>';
  }
  function lineServiceOptions(line) {
    var t = current();
    if (!t.per_line_service) return '';
    return '<select class="line-service" data-line-service>' + t.per_line_service.options.map(function (o) {
      return '<option value="' + SP.store.esc(o) + '"' + (line.service === o ? ' selected' : '') + '>' + SP.store.esc(o) + '</option>';
    }).join('') + '</select>';
  }
  function switchTemplate(id) {
    var s = SP.store.settings();
    var t = SP.store.template(id);
    s.template_id = id;
    s.template_version = t.version || 1;
    SP.store.saveSettings(s);
    // Keep the active business profile in sync with the chosen category.
    var b = SP.store.activeBusiness();
    if (b && b.template_id !== id) {
      b.template_id = id;
      SP.store.save('businesses');
    }
  }
  window.SP = window.SP || {};
  SP.templates = { current: current, label: label, templateName: templateName, renderSpecialFields: renderSpecialFields, collectSpecialFields: collectSpecialFields, lineVariantField: lineVariantField, lineUnitOptions: lineUnitOptions, lineServiceOptions: lineServiceOptions, switchTemplate: switchTemplate };
})();
