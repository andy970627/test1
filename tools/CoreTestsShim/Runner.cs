// 反射執行器：找出所有帶 [Test] 或 [TestCase] 的方法，依 NUnit 3 的預設行為執行。
// 每個測試類別只建一個實例（NUnit 3 預設共用同一個實例），每個測試前跑 [SetUp]、後跑 [TearDown]。
// 用法（在 repo 根目錄）：
//   dotnet run --project tools/CoreTestsShim -p:Src=$PWD              全部跑（目前 372 項＝CI 的 CoreTests 364＋NightSimTests 8）
//   dotnet run --project tools/CoreTestsShim -p:Src=$PWD -- Boulder   只跑全名含 Boulder 的測試；加 -v 列出每項
//   dotnet run --project tools/CoreTestsShim -p:Src=$PWD -- --selftest  替身自我檢查（故意失敗的測試一定要被抓到）
// 注意：這是替身，語意盡量對齊 NUnit 3.14，但替身全過不等於 CI 全過。
// 退出碼：全過 0，有失敗 1，找不到任何測試 2。
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using NUnit.Framework;

namespace CoreTestsShim
{
    public static class Runner
    {
        public sealed class Result
        {
            public int Passed;
            public readonly List<string> Failures = new List<string>();
            public int Total => Passed + Failures.Count;
        }

        public static int Main(string[] args)
        {
            if (args.Contains("--selftest")) return SelfTests.Run();
            bool verbose = args.Contains("-v");
            string filter = args.FirstOrDefault(a => !a.StartsWith("-"));
            var types = typeof(Runner).Assembly.GetTypes()
                .Where(t => t.Namespace != "CoreTestsShim.SelfTestFixtures");
            var r = RunTypes(types, filter, verbose);
            foreach (var f in r.Failures) Console.WriteLine("失敗 " + f);
            Console.WriteLine($"通過 {r.Passed}／共 {r.Total}，失敗 {r.Failures.Count}");
            if (r.Total == 0) return 2;
            return r.Failures.Count == 0 ? 0 : 1;
        }

        public static bool IsTestMethod(MethodInfo m) =>
            m.GetCustomAttributes(typeof(TestAttribute), true).Length > 0 ||
            m.GetCustomAttributes(typeof(TestCaseAttribute), true).Length > 0;

        public static Result RunTypes(IEnumerable<Type> types, string filter, bool verbose)
        {
            var r = new Result();
            foreach (var t in types.Where(t => t.IsClass && !t.IsAbstract).OrderBy(t => t.FullName, StringComparer.Ordinal))
            {
                var methods = t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static)
                    .Where(IsTestMethod).OrderBy(m => m.Name, StringComparer.Ordinal).ToList();
                if (methods.Count == 0) continue;
                var setUps = t.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                    .Where(m => m.GetCustomAttributes(typeof(SetUpAttribute), true).Length > 0).ToList();
                var tearDowns = t.GetMethods(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                    .Where(m => m.GetCustomAttributes(typeof(TearDownAttribute), true).Length > 0).ToList();
                object instance = null;
                foreach (var m in methods)
                {
                    var cases = m.GetCustomAttributes(typeof(TestCaseAttribute), true).Cast<TestCaseAttribute>().ToList();
                    var argSets = new List<object[]>();
                    if (cases.Count == 0) argSets.Add(new object[0]);
                    else argSets.AddRange(cases.Select(c => c.Arguments));
                    foreach (var raw in argSets)
                    {
                        string name = $"{t.FullName}.{m.Name}" + (cases.Count > 0 ? "(" + string.Join(",", raw.Select(Show)) + ")" : "");
                        if (filter != null && name.IndexOf(filter, StringComparison.Ordinal) < 0) continue;
                        string err = null;
                        try
                        {
                            if (!m.IsStatic && instance == null) instance = Activator.CreateInstance(t);
                            object[] callArgs = Coerce(raw, m.GetParameters());
                            foreach (var s in setUps) s.Invoke(instance, null);
                            try { m.Invoke(m.IsStatic ? null : instance, callArgs); }
                            finally { foreach (var d in tearDowns) d.Invoke(instance, null); }
                        }
                        catch (Exception e)
                        {
                            while (e is TargetInvocationException && e.InnerException != null) e = e.InnerException;
                            err = e is AssertionException ? e.Message : e.GetType().Name + ": " + e.Message;
                        }
                        if (err == null) { r.Passed++; if (verbose) Console.WriteLine("通過 " + name); }
                        else r.Failures.Add(name + "\n    " + err.Replace("\n", "\n    "));
                    }
                }
            }
            return r;
        }

        static string Show(object o) => o == null ? "null" : o is string s ? "\"" + s + "\"" : Convert.ToString(o, System.Globalization.CultureInfo.InvariantCulture);

        // NUnit 會把 [TestCase] 的引數轉成參數型別（例如 double 字面值給 float 參數）
        static object[] Coerce(object[] raw, ParameterInfo[] ps)
        {
            if (raw.Length != ps.Length)
                throw new ArgumentException($"TestCase 引數 {raw.Length} 個，方法參數 {ps.Length} 個");
            var outArgs = new object[raw.Length];
            for (int i = 0; i < raw.Length; i++)
            {
                var pt = Nullable.GetUnderlyingType(ps[i].ParameterType) ?? ps[i].ParameterType;
                var v = raw[i];
                if (v == null || pt.IsInstanceOfType(v)) outArgs[i] = v;
                else if (pt.IsEnum) outArgs[i] = Enum.ToObject(pt, v);
                else outArgs[i] = Convert.ChangeType(v, pt, System.Globalization.CultureInfo.InvariantCulture);
            }
            return outArgs;
        }
    }
}
