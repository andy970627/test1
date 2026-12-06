using System;
using System.Globalization;
using System.IO;

namespace Odyssey.Core
{
    /// <summary>實測紀錄每輪一行。</summary>
    public static class PlaytestCsv
    {
        /// <summary>v4 多了 flags 欄（實驗開關；v3 多了 difficulty、v2 多了 rescued、lost），每次換欄位就換檔名，避免欄位標題對不上。</summary>
        public const string FileName = "blind_cave_v4_playtest.csv";

        /// <summary>boulder＝這一夜開口最大值（公分）；rescued＝帶出的同伴；lost＝這一夜被吃或砸死的同伴。</summary>
        static readonly char[] NeedsQuote = { ',', '"', '\n', '\r' };

        public const string Header ="time,night,crew,boulder,rescued,lost,phase,outcome,seconds,difficulty,flags";

        /// <summary>附加一行；檔案被鎖住（例如在 Excel 開著）時回傳 false，不丟例外，遊戲照常進行。</summary>
        public static bool TryAppend(string path, string line, out string error)
        {
            try
            {
                File.AppendAllText(path, line + "\n");
                error = null;
                return true;
            }
            // 路徑不合法（ArgumentException）、平台不支援寫檔（NotSupportedException，WebGL）也一樣只回報不丟出。
            catch (Exception e)
            {
                error = e.Message;
                return false;
            }
        }

        public static string Line(DateTime time, int night, int crew, int boulderCm, int rescued, int lost, LoopPhase phase, string outcome, float seconds, DifficultyLevel difficulty, string flags)
        {
            var c = CultureInfo.InvariantCulture;
            return string.Join(",",
                time.ToString("yyyy-MM-dd HH:mm:ss", c),
                night.ToString(c),
                crew.ToString(c),
                boulderCm.ToString(c),
                rescued.ToString(c),
                lost.ToString(c),
                phase.ToString(),
                Escape(outcome),
                seconds.ToString("F1", c),
                difficulty.ToString(),
                Escape(flags));
        }

        /// <summary>文字欄位含逗號、引號或換行時用雙引號包起來（內部引號寫兩次），避免整列欄位錯位；其他照原樣。</summary>
        public static string Escape(string field)
        {
            if (string.IsNullOrEmpty(field))
                return field ?? "";
            if (field.IndexOfAny(NeedsQuote) < 0)
                return field;
            return "\"" + field.Replace("\"", "\"\"") + "\"";
        }
    }
}
