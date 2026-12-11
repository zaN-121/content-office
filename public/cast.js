'use strict';
// Editor pemeran suara (ElevenLabs) di form divisi. Dibangun ulang hanya saat struktur berubah
// (tambah, hapus, template, hasil casting), jadi isian yang sedang diketik tidak hilang saat realtime.
window.CastEditor = function CastEditor({ root, el, api }) {
  const MAX_TOKOH = 4;
  const MODEL_LABEL = {
    eleven_multilingual_v2: 'Multilingual v2 (stabil, untuk narasi)',
    eleven_v3: 'v3 (ekspresif, mendukung tag seperti [berbisik])',
    eleven_flash_v2_5: 'Flash v2.5 (cepat, lebih murah)',
  };
  const SLIDERS = [
    ['stability', 'Kestabilan', 0, 1, 0.05, 'Rendah: lebih ekspresif. Tinggi: lebih datar dan konsisten.'],
    ['similarity', 'Kemiripan', 0, 1, 0.05, 'Seberapa dekat dengan suara asli.'],
    ['style', 'Gaya', 0, 1, 0.05, 'Menebalkan ciri khas suara. Di atas 0,5 bisa tidak stabil.'],
    ['speed', 'Kecepatan', 0.7, 1.2, 0.05, '1 = normal.'],
  ];
  const DEFAULTS = { stability: 0.5, similarity: 0.75, style: 0, speed: 1 };
  const SAMPLE = 'Halo, ini contoh suara saya untuk kanal ini. Apakah karakternya sudah pas?';

  let cast = [];
  let info = { enabled: false, mock: false, models: Object.keys(MODEL_LABEL), presets: {} };
  let voiceList = null;
  let seq = 0;

  const listId = 'castVoiceOptions';
  const datalist = el('datalist', { id: listId });
  const note = el('p', { class: 'muted small' });
  const presetSel = el('select', { 'aria-label': 'Template genre' });
  const presetBtn = el('button', { type: 'button', class: 'btn small', text: 'Ganti dengan template', onclick: applyPreset });
  const list = el('div', { class: 'cast-list' });
  const addRow = el('div', { class: 'row wrap' });
  const summary = el('summary');
  const fold = el('details', { class: 'fold', 'data-k': 'cast' }, [
    summary,
    el('div', { class: 'fold-body' }, [note, el('div', { class: 'row wrap cast-preset' }, [presetSel, presetBtn]), list, addRow, datalist]),
  ]);
  root.replaceChildren(fold);

  const blank = (role) => ({ uid: ++seq, key: '', role, name: '', persona: '', voiceId: '', model: info.models[0], settings: { ...DEFAULTS } });
  const tokohCount = () => cast.filter((a) => a.role === 'tokoh').length;
  const hasNarator = () => cast.some((a) => a.role === 'narator');
  const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

  function updateSummary() {
    const withVoice = cast.filter((a) => a.voiceId).length;
    summary.textContent = cast.length
      ? `Pemeran suara: ${cast.length} orang, ${withVoice} sudah punya suara`
      : 'Pemeran suara (opsional): narasi memakai suara bawaan';
  }

  function setNote() {
    if (info.mock) note.textContent = 'Mode simulasi: contoh dan casting memakai audio hening tiruan, bukan suara ElevenLabs.';
    else if (!info.enabled) note.textContent = 'Kunci ElevenLabs belum diisi. Pemeran dan Voice ID tetap bisa disimpan, tetapi contoh suara, daftar suara akun, dan casting baru bisa dipakai setelah ELEVENLABS_API_KEY diisi di .env dan kantor dimulai ulang.';
    else note.textContent = 'Satu narator dan sampai 4 tokoh. Pemeran tanpa Voice ID diabaikan saat produksi. Penulis menulis naskah sesuai persona.';
  }

  function applyPreset() {
    const p = info.presets[presetSel.value];
    if (!p) return;
    cast = p.map((a) => ({ ...blank(a.role), ...a, settings: { ...DEFAULTS } }));
    render();
  }

  function loadVoices() {
    if (voiceList || !info.enabled) return;
    voiceList = [];
    api('/api/voices')
      .then((r) => {
        voiceList = r.voices;
        datalist.replaceChildren(...voiceList.map((v) => el('option', { value: v.voiceId, label: `${v.name}${v.category ? ` (${v.category})` : ''}` })));
      })
      .catch((err) => {
        voiceList = null;
        note.textContent = `Daftar suara akun gagal dimuat: ${err.message}`;
      });
  }

  function field(label, input, hint) {
    return el('label', {}, [label, hint ? el('span', { class: 'muted small', text: ` ${hint}` }) : null, input]);
  }

  function playIn(box, audio, mediaType, label) {
    const player = el('audio', { controls: true, src: `data:${mediaType};base64,${audio}`, 'aria-label': label });
    box.replaceChildren(player);
    player.play().catch(() => {});
  }

  function actorCard(a) {
    const msg = el('p', { class: 'error' });
    const result = el('div', { class: 'cast-result' });
    const input = (key, props) => {
      const n = el(props.tag || 'input', { ...props, tag: undefined });
      n.value = a[key] ?? '';
      n.oninput = () => {
        a[key] = n.value;
        if (key === 'name' && !a.keyLocked) a.key = a.role === 'narator' ? 'narator' : slug(n.value) || '';
        if (key === 'voiceId') updateSummary();
      };
      return n;
    };

    const role = el('select', { 'aria-label': 'Peran' }, [
      el('option', { value: 'narator', text: 'Narator' }),
      el('option', { value: 'tokoh', text: 'Tokoh' }),
    ]);
    role.value = a.role;
    role.onchange = () => {
      if (role.value === 'narator' && cast.some((x) => x !== a && x.role === 'narator')) {
        role.value = a.role;
        msg.textContent = 'Sudah ada narator. Ubah narator lama menjadi tokoh dulu.';
        return;
      }
      if (role.value === 'tokoh' && a.role !== 'tokoh' && tokohCount() >= MAX_TOKOH) {
        role.value = a.role;
        msg.textContent = `Maksimal ${MAX_TOKOH} tokoh.`;
        return;
      }
      a.role = role.value;
      if (!a.keyLocked) a.key = a.role === 'narator' ? 'narator' : slug(a.name);
      render();
    };

    const model = el('select', {}, info.models.map((m) => el('option', { value: m, text: MODEL_LABEL[m] || m })));
    model.value = a.model;
    model.onchange = () => (a.model = model.value);

    const voice = input('voiceId', { maxlength: '40', placeholder: 'Tempel Voice ID atau pilih dari akun', list: listId, autocomplete: 'off', spellcheck: 'false' });
    voice.onfocus = loadVoices;

    const sliders = SLIDERS.map(([k, label, min, max, step, hint]) => {
      const out = el('output', { text: String(a.settings[k]) });
      const r = el('input', { type: 'range', min, max, step, value: a.settings[k], 'aria-label': label });
      r.oninput = () => {
        a.settings[k] = Number(r.value);
        out.textContent = r.value;
      };
      return el('label', { class: 'cast-slider' }, [el('span', {}, [label, ' ', out]), r, el('span', { class: 'muted small', text: hint })]);
    });

    const busy = (btn, on, text) => {
      btn.disabled = on;
      btn.textContent = text;
    };

    const previewBtn = el('button', { type: 'button', class: 'btn small', text: 'Dengar contoh' });
    previewBtn.onclick = async () => {
      msg.textContent = '';
      if (!a.voiceId) return (msg.textContent = 'Isi Voice ID dulu, atau buat lewat Casting suara.');
      busy(previewBtn, true, 'Membuat contoh');
      try {
        const r = await api('/api/voices/preview', { method: 'POST', body: { voiceId: a.voiceId, model: a.model, settings: a.settings, text: SAMPLE } });
        playIn(result, r.audio, r.mediaType, `Contoh suara ${a.name}`);
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        busy(previewBtn, false, 'Dengar contoh');
      }
    };

    const castBtn = el('button', { type: 'button', class: 'btn small', text: 'Casting suara' });
    castBtn.onclick = async () => {
      msg.textContent = '';
      if (!a.name.trim()) return (msg.textContent = 'Isi nama pemeran dulu.');
      busy(castBtn, true, 'Membuat 3 contoh');
      try {
        const r = await api('/api/voices/design', { method: 'POST', body: { persona: a.persona, model: a.model } });
        result.replaceChildren(
          el('p', { class: 'muted small', text: `Dengarkan ketiganya, lalu pilih satu. Teks contoh: "${r.text}"` }),
          ...r.previews.map((p, i) => {
            const choose = el('button', { type: 'button', class: 'btn small primary', text: `Pakai suara ${i + 1}` });
            choose.onclick = async () => {
              busy(choose, true, 'Menyimpan');
              try {
                const rejected = r.previews.filter((x) => x !== p).map((x) => x.generatedVoiceId);
                const saved = await api('/api/voices/create', { method: 'POST', body: { generatedVoiceId: p.generatedVoiceId, name: a.name, persona: a.persona, rejectedIds: rejected } });
                a.voiceId = saved.voiceId;
                voiceList = null;
                render();
              } catch (err) {
                msg.textContent = err.message;
                busy(choose, false, `Pakai suara ${i + 1}`);
              }
            };
            return el('div', { class: 'cast-take' }, [
              el('span', { class: 'small', text: `Suara ${i + 1}` }),
              el('audio', { controls: true, src: `data:${p.mediaType};base64,${p.audio}`, 'aria-label': `Contoh casting ${i + 1} untuk ${a.name}` }),
              choose,
            ]);
          }),
        );
      } catch (err) {
        msg.textContent = err.message;
      } finally {
        busy(castBtn, false, 'Casting suara');
      }
    };
    if (!info.enabled) {
      previewBtn.disabled = true;
      castBtn.disabled = true;
    }

    const removeBtn = el('button', { type: 'button', class: 'btn small quiet danger', text: 'Hapus pemeran' });
    removeBtn.onclick = () => {
      cast = cast.filter((x) => x !== a);
      render();
    };

    return el('fieldset', { class: 'cast-actor' }, [
      el('legend', { text: a.name || (a.role === 'narator' ? 'Narator baru' : 'Tokoh baru') }),
      el('div', { class: 'row' }, [field('Nama', input('name', { maxlength: '40', required: true, placeholder: 'Nama yang dipakai di naskah' })), field('Peran', role)]),
      field('Persona', input('persona', { tag: 'textarea', rows: '2', maxlength: '400', placeholder: 'Usia, karakter suara, tempo, logat, kebiasaan bicara' }), '(dibaca Penulis dan dipakai untuk casting)'),
      field('Voice ID', voice),
      field('Model suara', model),
      el('details', { class: 'fold', 'data-k': `cast-set-${a.uid}` }, [el('summary', { text: 'Pengaturan suara' }), el('div', { class: 'fold-body' }, sliders)]),
      el('div', { class: 'row wrap' }, [previewBtn, castBtn, el('span', { class: 'spacer' }), removeBtn]),
      result,
      msg,
    ]);
  }

  function render() {
    list.replaceChildren(...(cast.length ? cast.map(actorCard) : [el('p', { class: 'muted small', text: 'Belum ada pemeran. Pilih template genre di atas, atau tambah narator.' })]));
    const addN = el('button', { type: 'button', class: 'btn small', text: 'Tambah narator', onclick: () => ((cast = [blank('narator'), ...cast]), render()) });
    const addT = el('button', { type: 'button', class: 'btn small', text: 'Tambah tokoh', onclick: () => ((cast = [...cast, blank('tokoh')]), render()) });
    addN.disabled = hasNarator();
    addT.disabled = tokohCount() >= MAX_TOKOH;
    addRow.replaceChildren(addN, addT);
    for (const a of cast) if (a.role === 'narator' && !a.keyLocked) a.key = 'narator';
    updateSummary();
  }

  return {
    setInfo(next) {
      info = { ...info, ...(next || {}) };
      presetSel.replaceChildren(
        el('option', { value: '', text: 'Template genre' }),
        ...Object.keys(info.presets).map((k) => el('option', { value: k, text: k[0].toUpperCase() + k.slice(1) })),
      );
      setNote();
    },
    open(division) {
      // Kunci pemeran yang sudah tersimpan tidak diubah, supaya label pembicara di naskah lama tetap cocok.
      cast = ((division && division.cast) || []).map((a) => ({ ...blank(a.role), ...a, settings: { ...DEFAULTS, ...(a.settings || {}) }, keyLocked: true }));
      fold.open = false;
      presetSel.value = '';
      setNote();
      render();
    },
    value() {
      return cast.map((a, i) => ({
        key: a.key || (a.role === 'narator' ? 'narator' : `tokoh-${i + 1}`),
        role: a.role,
        name: a.name,
        persona: a.persona,
        voiceId: a.voiceId.trim(),
        model: a.model,
        settings: a.settings,
      }));
    },
  };
};
