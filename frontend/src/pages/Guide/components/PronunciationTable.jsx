import React from 'react';

const PRONUNCIATION_RULES = [
  {
    letter: 'c',
    rule: (
      <>
        a, o, u ve ünsüzlerden önce <b>k</b>; e, i, y, ae, oe önünde <b>s</b>
      </>
    ),
    examples: ['clavicula', 'scapula', 'crista', 'cerebrum'],
    pronunciations: ['klavikula', 'skapula', 'krista', 'serebrum'],
  },
  {
    letter: 'g',
    rule: (
      <>
        a, o, u önünde <b>g</b>; e, i, y önünde <b>j</b>. Not: Bazı Latince anatomi terimlerinde sert <b>g</b> de duyulur.
      </>
    ),
    examples: ['gaster', 'myalgia', 'gynaecologia'],
    pronunciations: ['gaster', 'miyalji', 'jinekoloji'],
  },
  {
    letter: 'y',
    rule: (
      <>
        <b>i</b>. Not: i ya da y&apos;den sonra ünlü gelince Türkçe söyleyişte y sesi duyulur.
      </>
    ),
    examples: ['thymus', 'cilium', 'myocardium'],
    pronunciations: ['timus', 'silyum', 'miyokardiyum'],
  },
  {
    letter: 'x',
    rule: (
      <>
        <b>ks</b>
      </>
    ),
    examples: ['thorax', 'xiphoid'],
    pronunciations: ['toraks', 'ksifoid'],
  },
  {
    letter: 'ch',
    rule: (
      <>
        <b>k</b>
      </>
    ),
    examples: ['cholera'],
    pronunciations: ['kolera'],
  },
  {
    letter: 'ph',
    rule: (
      <>
        <b>f</b>
      </>
    ),
    examples: ['pharynx'],
    pronunciations: ['farinks'],
  },
  {
    letter: 'th',
    rule: (
      <>
        <b>t</b>
      </>
    ),
    examples: ['thorax'],
    pronunciations: ['toraks'],
  },
  {
    letter: 'rh, rrh',
    rule: (
      <>
        <b>r</b>
      </>
    ),
    examples: ['rhinitis', 'myorrhexis'],
    pronunciations: ['rinitis', 'miyoreksis'],
  },
  {
    letter: 'sch',
    rule: (
      <>
        Çoğunlukla <b>ş</b>, ama terime göre değişir
      </>
    ),
    examples: ['schizophrenia', 'ischium'],
    pronunciations: ['şizofreni', 'iskium'],
  },
  {
    letter: 't',
    rule: (
      <>
        i + ünlü önünde genellikle <b>s</b>; önünde s varsa <b>t</b> kalır
      </>
    ),
    examples: ['articulatio', 'ostium'],
    pronunciations: ['artikulasyo', 'ostium'],
  },
  {
    letter: 's',
    rule: (
      <>
        İki ünlü arasındaki tek s, <b>z</b> okunur; çift ss, <b>s</b> kalır
      </>
    ),
    examples: ['oesophagus', 'fossa'],
    pronunciations: ['özofagus', 'fossa'],
  },
  {
    letter: 'j',
    rule: (
      <>
        Ünlüden önce <b>y</b>
      </>
    ),
    examples: ['jejunum', 'junctura'],
    pronunciations: ['yeyunum', 'yunktura'],
  },
  {
    letter: 'qu',
    rule: (
      <>
        <b>ku</b>
      </>
    ),
    examples: ['quadriceps'],
    pronunciations: ['kuadriseps'],
  },
  {
    letter: 'ae',
    rule: (
      <>
        <b>e</b>
      </>
    ),
    examples: ['caecum', 'anaemia'],
    pronunciations: ['sekum', 'anemi'],
  },
  {
    letter: 'oe',
    rule: (
      <>
        <b>ö</b>
      </>
    ),
    examples: ['oedema', 'oesophagus'],
    pronunciations: ['ödem', 'özofagus'],
  },
  {
    letter: 'eu',
    rule: (
      <>
        Çoğunlukla <b>ö</b>, bazı terimlerde <b>ev</b>
      </>
    ),
    examples: ['neuron', 'pleura'],
    pronunciations: ['nöron', 'plevra'],
  },
  {
    letter: 'au',
    rule: (
      <>
        Tek bir kural yok, terime göre: <b>au</b> kalır, <b>av</b> okunur ya da Türkçeleşmiş kelimede <b>o</b> olur
      </>
    ),
    examples: ['cauda', 'trauma', 'autopsia'],
    pronunciations: ['kauda', 'travma', 'otopsi'],
  },
];

export const PronunciationTable = () => {
  return (
    <>
      {/* Masaüstü ve Tablet Tablosu (>= 640px) */}
      <div className="hidden sm:block bg-white border border-[#e3e8f1] rounded-[16px] overflow-hidden">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="p-[14px_18px] text-left font-extrabold text-[12px] leading-[1.2] uppercase tracking-[0.08em] text-[#475569] bg-[#f8fafc] border-b border-[#e3e8f1] w-[90px]">
                Harf
              </th>
              <th className="p-[14px_18px] text-left font-extrabold text-[12px] leading-[1.2] uppercase tracking-[0.08em] text-[#475569] bg-[#f8fafc] border-b border-[#e3e8f1]">
                Nasıl okunur
              </th>
              <th className="p-[14px_18px] text-left font-extrabold text-[12px] leading-[1.2] uppercase tracking-[0.08em] text-[#475569] bg-[#f8fafc] border-b border-[#e3e8f1] w-[170px]">
                Örnek
              </th>
              <th className="p-[14px_18px] text-left font-extrabold text-[12px] leading-[1.2] uppercase tracking-[0.08em] text-[#475569] bg-[#f8fafc] border-b border-[#e3e8f1] w-[130px]">
                Okunuşu
              </th>
            </tr>
          </thead>
          <tbody>
            {PRONUNCIATION_RULES.map((item, idx) => {
              const isEven = idx % 2 === 1;
              const isLast = idx === PRONUNCIATION_RULES.length - 1;
              const borderClass = isLast ? 'border-b-0' : 'border-b border-[#eef1f6]';

              return (
                <tr
                  key={item.letter}
                  className={isEven ? 'bg-[#fbfcfe]' : 'bg-white'}
                >
                  <td
                    className={`p-[14px_18px] align-top font-mono font-extrabold text-[16px] leading-[1.4] text-[#0f1b33] ${borderClass}`}
                  >
                    {item.letter}
                  </td>
                  <td
                    className={`p-[14px_18px] align-top font-normal text-[15px] leading-[1.55] text-[#334155] ${borderClass}`}
                  >
                    {item.rule}
                  </td>
                  <td
                    className={`p-[14px_18px] align-top font-normal text-[15px] leading-[1.55] text-[#334155] ${borderClass}`}
                  >
                    {item.examples.map((ex, i) => (
                      <React.Fragment key={ex}>
                        <span className="font-['Lora',serif] italic font-semibold text-[#0f1b33]">
                          {ex}
                        </span>
                        {i < item.examples.length - 1 && <br />}
                      </React.Fragment>
                    ))}
                  </td>
                  <td
                    className={`p-[14px_18px] align-top font-bold text-[15px] leading-[1.55] text-[#0f1b33] ${borderClass}`}
                  >
                    {item.pronunciations.map((pr, i) => (
                      <React.Fragment key={i}>
                        {pr}
                        {i < item.pronunciations.length - 1 && <br />}
                      </React.Fragment>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobil Kart Satırları (< 640px) */}
      <div className="block sm:hidden bg-white border border-[#e3e8f1] rounded-[16px] overflow-hidden">
        {PRONUNCIATION_RULES.map((item, idx) => {
          const isLast = idx === PRONUNCIATION_RULES.length - 1;
          const borderClass = isLast ? '' : 'border-b border-[#eef1f6]';

          return (
            <div
              key={item.letter}
              className={`grid grid-cols-[56px_1fr] gap-[14px] p-[16px] ${borderClass}`}
            >
              <span className="font-mono font-extrabold text-[20px] leading-[1.2] text-[#0f1b33]">
                {item.letter}
              </span>
              <div className="flex flex-col gap-[8px]">
                <span className="font-normal text-[15px] leading-[1.5] text-[#334155]">
                  {item.rule}
                </span>
                {item.examples.map((ex, i) => (
                  <div
                    key={ex}
                    className="flex gap-[8px] items-baseline flex-wrap font-bold text-[15px] text-[#0f1b33]"
                  >
                    <span className="font-['Lora',serif] italic font-semibold text-[#0f1b33]">
                      {ex}
                    </span>
                    <span className="text-[#94a3b8] font-normal">→</span>
                    <span>{item.pronunciations[i]}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};
