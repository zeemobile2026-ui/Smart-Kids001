import { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Printer,
  RotateCcw,
  ShieldCheck,
  Star,
  XCircle,
} from 'lucide-react';
import { getVerifiedNativeCount } from '../data/audioManifest';
import { KHMER_CONSONANTS } from '../data/consonants';
import {
  runVerificationMatrix,
  type VerificationMatrixRow,
} from '../lib/recognition';
import type { KhmerConsonant, ProgressState } from '../types';

interface ProgressPageProps {
  progress: ProgressState;
  onUpdateName: (name: string) => void;
  onResetAll: () => void;
  onPracticeConsonant: (consonant: KhmerConsonant) => void;
}

const ACHIEVEMENTS = [
  { id: 'first_letter', title: 'អ្នកចាប់ផ្តើមដំបូង', desc: 'រៀនអក្សរដំបូង' },
  { id: 'explorer_10', title: 'អ្នករុករកអក្សរ', desc: 'រៀនបាន ១០ តួ' },
  { id: 'alphabet_reader', title: 'ស្គាល់អក្សរទាំង ៣៣', desc: 'រៀនគ្រប់ ៣៣ តួ' },
  { id: 'first_writer', title: 'ដៃសរសេរដំបូង', desc: 'គូរត្រូវអក្សរ ១ តួ' },
  { id: 'writer_10', title: 'សិស្សឧស្សាហ៍', desc: 'គូរត្រូវបាន ១០ តួ' },
  { id: 'master_writer', title: 'ជើងឯកសរសេរខ្មែរ', desc: 'គូរត្រូវគ្រប់ ៣៣ តួ' },
  { id: 'star_collector', title: 'អ្នកសន្សំផ្កាយ', desc: 'ប្រមូលបាន ១៥ ផ្កាយ' },
  { id: 'game_champion', title: 'ជើងឯកល្បែង', desc: 'ទទួលពិន្ទុ ៥ ក្នុងល្បែង' },
];

export function ProgressPage({
  progress,
  onUpdateName,
  onResetAll,
  onPracticeConsonant,
}: ProgressPageProps) {
  const [nameInput, setNameInput] = useState(progress.childName);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [matrixRows, setMatrixRows] = useState<VerificationMatrixRow[] | null>(null);
  const [runningMatrix, setRunningMatrix] = useState(false);

  const practiceList = KHMER_CONSONANTS.filter(
    (c) => (progress.wrongAttempts[c.id] ?? 0) > 0 && !progress.drawnMasteredIds.includes(c.id),
  );
  const verifiedNativeCount = getVerifiedNativeCount();

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim() || 'កុមារឆ្លាត';
    setNameInput(trimmed);
    onUpdateName(trimmed);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleRunMatrix = async () => {
    setRunningMatrix(true);
    try {
      const rows = await runVerificationMatrix();
      setMatrixRows(rows);
    } finally {
      setRunningMatrix(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 md:px-6 md:py-8">
      {/* Overview Metrics */}
      <section className="no-print space-y-4">
        <h1 className="text-2xl font-bold text-[#2C241E] md:text-3xl">
          វឌ្ឍនភាព និងរង្វាន់
        </h1>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="card-warm rounded-2xl p-5">
            <div className="text-sm text-[#665B52]">អក្សរបានរៀន</div>
            <div className="tabular-nums mt-1 text-3xl font-bold text-[#1D827C]">
              {`${progress.learnedIds.length} / 33`}
            </div>
          </div>

          <div className="card-warm rounded-2xl p-5">
            <div className="text-sm text-[#665B52]">គូរបានត្រឹមត្រូវ</div>
            <div className="tabular-nums mt-1 text-3xl font-bold text-[#358357]">
              {`${progress.drawnMasteredIds.length} / 33`}
            </div>
          </div>

          <div className="card-warm rounded-2xl p-5">
            <div className="text-sm text-[#665B52]">ផ្កាយសរុប</div>
            <div className="tabular-nums mt-1 inline-flex items-center gap-2 text-3xl font-bold text-[#CF8314]">
              <Star className="h-6 w-6 fill-[#CF8314] text-[#CF8314]" />
              {progress.stars}
            </div>
          </div>

          <div className="card-warm rounded-2xl p-5">
            <div className="text-sm text-[#665B52]">សមិទ្ធផល</div>
            <div className="tabular-nums mt-1 text-3xl font-bold text-[#3B6FB6]">
              {`${progress.achievements.length} / ${ACHIEVEMENTS.length}`}
            </div>
          </div>
        </div>
      </section>

      {/* Editable Child Name + Printable Completion Certificate */}
      <section className="space-y-4">
        <div className="no-print flex flex-wrap items-end justify-between gap-4">
          <form onSubmit={handleSaveName} className="flex flex-wrap items-end gap-3">
            <label className="block space-y-1">
              <span className="text-sm font-bold text-[#2C241E]">ឈ្មោះកុមារ (សម្រាប់វិញ្ញាបនបត្រ)</span>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={40}
                className="block w-64 rounded-xl border border-[#DED2C2] bg-white px-4 py-2.5 text-base font-bold text-[#2C241E] focus:border-[#1D827C] focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="rounded-xl bg-[#1D827C] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#176B66]"
            >
              រក្សាទុកឈ្មោះ
            </button>
          </form>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5D7C4] bg-[#FEF7EC] px-5 py-2.5 text-sm font-bold text-[#8E5B10] transition-colors hover:bg-[#FBEFDC]"
          >
            <Printer className="h-4 w-4" />
            បោះពុម្ពវិញ្ញាបនបត្រ
          </button>
        </div>

        {/* Printable Certificate */}
        <div className="print-only-certificate rounded-3xl border-4 border-double border-[#CF8314] bg-white p-8 text-center shadow-sm md:p-12">
          <Award className="mx-auto h-12 w-12 text-[#CF8314]" />
          <div className="mt-3 text-sm font-bold text-[#1D827C]">អក្សរខ្មែររីករាយ</div>
          <h2 className="mt-2 text-3xl font-bold text-[#2C241E] md:text-4xl">
            វិញ្ញាបនបត្រកោតសរសើរ
          </h2>
          <p className="mt-4 text-base text-[#665B52]">សូមកោតសរសើរ និងផ្តល់ជូន</p>
          <p className="mt-2 text-3xl font-bold text-[#DC5442] md:text-4xl">
            {progress.childName}
          </p>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#4E443C]">
            {`ដែលបានខិតខំរៀនសូត្រ ហាត់អាន និងហាត់គូរព្យញ្ជនៈខ្មែរបាន ${progress.drawnMasteredIds.length} ក្នុងចំណោម ៣៣ តួ និងទទួលបានផ្កាយសរុប ${progress.stars}។`}
          </p>
          <div className="mt-8 flex items-center justify-center gap-6 text-sm text-[#7D6E62]">
            <span>រក្សាទុកក្នុងកម្មវិធី អក្សរខ្មែររីករាយ</span>
          </div>
        </div>
      </section>

      {/* Achievements */}
      <section className="no-print space-y-4">
        <h2 className="text-xl font-bold text-[#2C241E]">សមិទ្ធផល និងមេដាយ</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ACHIEVEMENTS.map((ach) => {
            const unlocked = progress.achievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-4 ${
                  unlocked
                    ? 'border-[#EBD6AE] bg-[#FEF9EE]'
                    : 'border-[#EDE4D8] bg-white opacity-65'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Star
                    className={`h-5 w-5 ${
                      unlocked ? 'fill-[#CF8314] text-[#CF8314]' : 'text-[#BFB4A6]'
                    }`}
                  />
                  <span className="text-sm font-bold text-[#2C241E]">{ach.title}</span>
                </div>
                <p className="mt-1 text-xs text-[#665B52]">{ach.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Parent / Teacher Dashboard */}
      <section className="no-print grid gap-6 lg:grid-cols-2">
        {/* Letters Needing More Practice */}
        <div className="card-warm space-y-4 rounded-3xl p-6">
          <h2 className="text-xl font-bold text-[#2C241E]">ផ្ទាំងមាតាបិតា និងគ្រូ: អក្សរត្រូវហាត់បន្ថែម</h2>
          {practiceList.length === 0 ? (
            <p className="text-sm leading-relaxed text-[#665B52]">
              មិនទាន់មានអក្សរដែលត្រូវហាត់បន្ថែមពិសេសទេ។ បន្តហាត់គូរជាមួយកូនឱ្យបានទៀងទាត់!
            </p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {practiceList.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onPracticeConsonant(c)}
                  className="flex items-center gap-2 rounded-xl border border-[#E6C3BC] bg-[#FDF4F2] px-3.5 py-2 text-sm font-bold text-[#8E2D20] hover:bg-[#F9E6E2]"
                >
                  <span className="text-2xl font-normal">{c.char}</span>
                  <span className="tabular-nums text-xs">{`(${progress.wrongAttempts[c.id]} ដង)`}</span>
                </button>
              ))}
            </div>
          )}

          {/* Reset with in-page confirmation */}
          <div className="border-t border-[#EDE4D8] pt-4">
            {!confirmingReset ? (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E6C3BC] bg-white px-4 py-2 text-sm font-bold text-[#B83B2A] transition-colors hover:bg-[#FDF1EE]"
              >
                <RotateCcw className="h-4 w-4" />
                កំណត់វឌ្ឍនភាពឡើងវិញ
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E6C3BC] bg-[#FDF4F2] p-3.5">
                <span className="text-sm font-bold text-[#8E2D20]">
                  តើអ្នកប្រាកដថាចង់លុបទិន្នន័យទាំងអស់មែនទេ?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setNameInput('កុមារឆ្លាត');
                    setConfirmingReset(false);
                  }}
                  className="rounded-lg bg-[#DC5442] px-3.5 py-1.5 text-sm font-bold text-white hover:bg-[#C14535]"
                >
                  បាទ/ចាស លុប
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="rounded-lg border border-[#EDE4D8] bg-white px-3.5 py-1.5 text-sm font-bold text-[#2C241E]"
                >
                  បោះបង់
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Transparency & Verification Matrix Card */}
        <div className="card-warm space-y-4 rounded-3xl p-6">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold text-[#2C241E]">ព័ត៌មានបច្ចេកទេសស្មោះត្រង់</h2>
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#1D827C]" />
          </div>

          <ul className="space-y-2 text-sm leading-relaxed text-[#4E443C]">
            <li>
              • កម្មវិធីនេះប្រើវិធីផ្គូផ្គងរូបរាង <strong>Blind Template Matching</strong> (Chamfer + Dice + 6×6×4 HOG) ជាមួយពុម្ព <strong>Khmer OS System</strong> និង API ពិនិត្យបន្ថែមបែប Blind លើម៉ាស៊ីនមេ។
            </li>
            <li>
              • <strong>គ្មាន</strong>ម៉ូដែល Neural Network បណ្តុះបណ្តាលពិសេស ឬសំណុំទិន្នន័យសរសេរដៃកុមារខ្មែរពិតប្រាកដភ្ជាប់មកជាមួយទេ។
            </li>
            <li>
              • ឯកសារសំឡេង MP3 ចំនួន 99 ឯកសារបច្ចុប្បន្នជាសំឡេង TTS បណ្តោះអាសន្ន ({verifiedNativeCount}/33 ផ្ទៀងផ្ទាត់ដោយអ្នកនិយាយខ្មែរដើម)។
            </li>
          </ul>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => void handleRunMatrix()}
              disabled={runningMatrix}
              className="rounded-xl border border-[#C8DFDC] bg-[#EEF7F6] px-4 py-2 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#DFEFED] disabled:opacity-60"
            >
              {runningMatrix ? 'កំពុងសាកល្បង...' : 'សាកល្បងតារាងផ្ទៀងផ្ទាត់ ៩ ករណី'}
            </button>
          </div>

          {matrixRows && (
            <div className="overflow-x-auto rounded-2xl border border-[#EDE4D8]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF4EC] text-[#665B52]">
                  <tr>
                    <th className="px-2.5 py-2">គោលដៅ</th>
                    <th className="px-2.5 py-2">គូរ</th>
                    <th className="px-2.5 py-2">រកឃើញ</th>
                    <th className="px-2.5 py-2">ពិន្ទុ</th>
                    <th className="px-2.5 py-2">លទ្ធផល</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E8DC] bg-white">
                  {matrixRows.map((row) => (
                    <tr key={`${row.target}-${row.drawn}`}>
                      <td className="px-2.5 py-1.5 text-base">{row.target}</td>
                      <td className="px-2.5 py-1.5 text-base">{row.drawn}</td>
                      <td className="px-2.5 py-1.5 text-base">{row.detected ?? '—'}</td>
                      <td className="tabular-nums px-2.5 py-1.5">
                        {`${row.top1Score} (Δ${row.margin})`}
                      </td>
                      <td className="px-2.5 py-1.5">
                        {row.passed ? (
                          <span className="inline-flex items-center gap-1 font-bold text-[#358357]">
                            <CheckCircle2 className="h-3.5 w-3.5" /> ជាប់
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-bold text-[#B83B2A]">
                            <XCircle className="h-3.5 w-3.5" /> មិនជាប់
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
