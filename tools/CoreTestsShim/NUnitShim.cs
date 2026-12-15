// NUnit 3.14 的最小替身：只實作 Assets/Odyssey/Tests/Editor 與 tools/NightSimTests 用到的部分。
// 相等判斷對齊 NUnit 的 NUnitEqualityComparer 常見行為：
//   數字跨型別比較（有 double/float 就轉 double，否則轉 decimal）、NaN 等於 NaN、
//   陣列與 IEnumerable 逐項比較（字串除外）、其餘用 Equals。
// 用到新的 NUnit API 時在這裡補，並在 SelfTests.cs 加一組會過與會失敗的檢查。
using System;
using System.Collections;
using System.Globalization;

namespace NUnit.Framework
{
    [AttributeUsage(AttributeTargets.Method, Inherited = true)] public class TestAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
    public class TestCaseAttribute : Attribute
    {
        public object[] Arguments { get; }
        public TestCaseAttribute(params object[] arguments) { Arguments = arguments ?? new object[] { null }; }
        public TestCaseAttribute(object arg) { Arguments = new[] { arg }; }
        public TestCaseAttribute(object arg1, object arg2) { Arguments = new[] { arg1, arg2 }; }
        public TestCaseAttribute(object arg1, object arg2, object arg3) { Arguments = new[] { arg1, arg2, arg3 }; }
    }
    [AttributeUsage(AttributeTargets.Method, Inherited = true)] public class SetUpAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Method, Inherited = true)] public class TearDownAttribute : Attribute { }
    [AttributeUsage(AttributeTargets.Class, AllowMultiple = true, Inherited = true)] public class TestFixtureAttribute : Attribute { }

    public class AssertionException : Exception { public AssertionException(string message) : base(message) { } }

    internal static class Eq
    {
        static bool IsNumeric(object o) => o is sbyte || o is byte || o is short || o is ushort || o is int || o is uint
            || o is long || o is ulong || o is float || o is double || o is decimal;

        public static bool AreEqual(object x, object y)
        {
            if (x == null || y == null) return x == null && y == null;
            if (ReferenceEquals(x, y)) return true;
            if (IsNumeric(x) && IsNumeric(y))
            {
                if (x is double || y is double || x is float || y is float)
                {
                    double a = Convert.ToDouble(x, CultureInfo.InvariantCulture), b = Convert.ToDouble(y, CultureInfo.InvariantCulture);
                    if (double.IsNaN(a) && double.IsNaN(b)) return true;
                    return a.Equals(b);
                }
                return Convert.ToDecimal(x, CultureInfo.InvariantCulture) == Convert.ToDecimal(y, CultureInfo.InvariantCulture);
            }
            if (x is string || y is string) return x.Equals(y);
            if (x is Array ax && y is Array ay && ax.Rank != ay.Rank) return false;
            if (x is IEnumerable ex && y is IEnumerable ey && !(x is IDictionary) && !(y is IDictionary))
            {
                var ix = ex.GetEnumerator(); var iy = ey.GetEnumerator();
                while (true)
                {
                    bool mx = ix.MoveNext(), my = iy.MoveNext();
                    if (mx != my) return false;
                    if (!mx) return true;
                    if (!AreEqual(ix.Current, iy.Current)) return false;
                }
            }
            if (x is IDictionary dx && y is IDictionary dy)
            {
                if (dx.Count != dy.Count) return false;
                foreach (var k in dx.Keys) if (!dy.Contains(k) || !AreEqual(dx[k], dy[k])) return false;
                return true;
            }
            return x.Equals(y);
        }

        public static string Show(object o)
        {
            if (o == null) return "null";
            if (o is string s) return "\"" + s + "\"";
            if (o is float f) return f.ToString("R", CultureInfo.InvariantCulture) + "f";
            if (o is double d) return d.ToString("R", CultureInfo.InvariantCulture) + "d";
            if (o is IEnumerable e)
            {
                var parts = new System.Collections.Generic.List<string>();
                foreach (var item in e) { if (parts.Count >= 10) { parts.Add("..."); break; } parts.Add(Show(item)); }
                return "< " + string.Join(", ", parts) + " >";
            }
            return Convert.ToString(o, CultureInfo.InvariantCulture);
        }
    }

    public static class Assert
    {
        static string Msg(string message, object[] args) =>
            string.IsNullOrEmpty(message) ? "" : "  " + (args != null && args.Length > 0 ? string.Format(message, args) : message) + "\n";

        static void Raise(string detail, string message, object[] args) =>
            throw new AssertionException(Msg(message, args) + detail);

        public static void AreEqual(object expected, object actual) => AreEqual(expected, actual, null, null);
        public static void AreEqual(object expected, object actual, string message, params object[] args)
        {
            if (!Eq.AreEqual(expected, actual)) Raise($"預期 {Eq.Show(expected)}，實際 {Eq.Show(actual)}", message, args);
        }
        public static void AreEqual(double expected, double actual, double delta) => AreEqual(expected, actual, delta, null, null);
        public static void AreEqual(double expected, double actual, double delta, string message, params object[] args)
        {
            if (double.IsNaN(expected) && double.IsNaN(actual)) return;
            if (double.IsInfinity(expected) || double.IsInfinity(actual))
            {
                if (expected.Equals(actual)) return;
            }
            else if (Math.Abs(expected - actual) <= Math.Abs(delta)) return;
            Raise($"預期 {expected.ToString("R", CultureInfo.InvariantCulture)} ± {delta.ToString("R", CultureInfo.InvariantCulture)}，實際 {actual.ToString("R", CultureInfo.InvariantCulture)}", message, args);
        }
        public static void AreEqual(double expected, double? actual, double delta) => AreEqual(expected, actual, delta, null, null);
        public static void AreEqual(double expected, double? actual, double delta, string message, params object[] args)
        {
            if (actual == null) Raise($"預期 {expected}，實際 null", message, args);
            AreEqual(expected, actual.Value, delta, message, args);
        }

        public static void AreNotEqual(object expected, object actual) => AreNotEqual(expected, actual, null, null);
        public static void AreNotEqual(object expected, object actual, string message, params object[] args)
        {
            if (Eq.AreEqual(expected, actual)) Raise($"預期不等於 {Eq.Show(expected)}，實際 {Eq.Show(actual)}", message, args);
        }
        public static void AreSame(object expected, object actual) => AreSame(expected, actual, null, null);
        public static void AreSame(object expected, object actual, string message, params object[] args)
        {
            if (!ReferenceEquals(expected, actual)) Raise($"預期同一個物件 {Eq.Show(expected)}，實際 {Eq.Show(actual)}", message, args);
        }

        public static void IsTrue(bool condition) => IsTrue(condition, null, null);
        public static void IsTrue(bool condition, string message, params object[] args) { if (!condition) Raise("預期 True，實際 False", message, args); }
        public static void IsTrue(bool? condition) => IsTrue(condition, null, null);
        public static void IsTrue(bool? condition, string message, params object[] args) { if (condition != true) Raise($"預期 True，實際 {Eq.Show(condition)}", message, args); }
        public static void True(bool condition, string message = null, params object[] args) => IsTrue(condition, message, args);
        public static void IsFalse(bool condition) => IsFalse(condition, null, null);
        public static void IsFalse(bool condition, string message, params object[] args) { if (condition) Raise("預期 False，實際 True", message, args); }
        public static void IsFalse(bool? condition) => IsFalse(condition, null, null);
        public static void IsFalse(bool? condition, string message, params object[] args) { if (condition != false) Raise($"預期 False，實際 {Eq.Show(condition)}", message, args); }
        public static void False(bool condition, string message = null, params object[] args) => IsFalse(condition, message, args);

        public static void IsNull(object anObject) => IsNull(anObject, null, null);
        public static void IsNull(object anObject, string message, params object[] args) { if (anObject != null) Raise($"預期 null，實際 {Eq.Show(anObject)}", message, args); }
        public static void IsNotNull(object anObject) => IsNotNull(anObject, null, null);
        public static void IsNotNull(object anObject, string message, params object[] args) { if (anObject == null) Raise("預期不是 null，實際 null", message, args); }

        public static void IsNotEmpty(string aString) => IsNotEmpty(aString, null, null);
        public static void IsNotEmpty(string aString, string message, params object[] args) { if (aString == "") Raise("預期不是空字串", message, args); }
        public static void IsNotEmpty(IEnumerable collection) => IsNotEmpty(collection, null, null);
        public static void IsNotEmpty(IEnumerable collection, string message, params object[] args)
        {
            if (collection == null) throw new ArgumentNullException(nameof(collection));
            if (!collection.GetEnumerator().MoveNext()) Raise("預期集合不是空的", message, args);
        }
        public static void IsEmpty(string aString, string message = null, params object[] args) { if (aString != "") Raise($"預期空字串，實際 {Eq.Show(aString)}", message, args); }
        public static void IsEmpty(IEnumerable collection, string message = null, params object[] args)
        {
            if (collection.GetEnumerator().MoveNext()) Raise($"預期空集合，實際 {Eq.Show(collection)}", message, args);
        }

        // 比較：NUnit 對每種數字型別各有一組多載，這裡收成 IComparable 加數字轉換
        static int Cmp(object a, object b)
        {
            if (a == null || b == null) throw new ArgumentNullException();
            bool na = a is IConvertible && !(a is string) && !(a is bool) && !(a is char) && !(a is DateTime) && !(a is Enum);
            bool nb = b is IConvertible && !(b is string) && !(b is bool) && !(b is char) && !(b is DateTime) && !(b is Enum);
            if (na && nb && a.GetType() != b.GetType())
            {
                if (a is double || b is double || a is float || b is float)
                    return Convert.ToDouble(a, CultureInfo.InvariantCulture).CompareTo(Convert.ToDouble(b, CultureInfo.InvariantCulture));
                return Convert.ToDecimal(a, CultureInfo.InvariantCulture).CompareTo(Convert.ToDecimal(b, CultureInfo.InvariantCulture));
            }
            return ((IComparable)a).CompareTo(b);
        }
        static bool BadFloat(object a, object b) =>
            (a is float fa && float.IsNaN(fa)) || (a is double da && double.IsNaN(da)) ||
            (b is float fb && float.IsNaN(fb)) || (b is double db && double.IsNaN(db));

        public static void Greater(IComparable arg1, IComparable arg2) => Greater(arg1, arg2, null, null);
        public static void Greater(IComparable arg1, IComparable arg2, string message, params object[] args)
        { if (BadFloat(arg1, arg2) || Cmp(arg1, arg2) <= 0) Raise($"預期大於 {Eq.Show(arg2)}，實際 {Eq.Show(arg1)}", message, args); }
        public static void GreaterOrEqual(IComparable arg1, IComparable arg2) => GreaterOrEqual(arg1, arg2, null, null);
        public static void GreaterOrEqual(IComparable arg1, IComparable arg2, string message, params object[] args)
        { if (BadFloat(arg1, arg2) || Cmp(arg1, arg2) < 0) Raise($"預期大於或等於 {Eq.Show(arg2)}，實際 {Eq.Show(arg1)}", message, args); }
        public static void Less(IComparable arg1, IComparable arg2) => Less(arg1, arg2, null, null);
        public static void Less(IComparable arg1, IComparable arg2, string message, params object[] args)
        { if (BadFloat(arg1, arg2) || Cmp(arg1, arg2) >= 0) Raise($"預期小於 {Eq.Show(arg2)}，實際 {Eq.Show(arg1)}", message, args); }
        public static void LessOrEqual(IComparable arg1, IComparable arg2) => LessOrEqual(arg1, arg2, null, null);
        public static void LessOrEqual(IComparable arg1, IComparable arg2, string message, params object[] args)
        { if (BadFloat(arg1, arg2) || Cmp(arg1, arg2) > 0) Raise($"預期小於或等於 {Eq.Show(arg2)}，實際 {Eq.Show(arg1)}", message, args); }

        // NUnit 的 Assert.Throws<T> 要求型別完全相同（衍生型別不算）
        public static T Throws<T>(Action code) where T : Exception => Throws<T>(code, null, null);
        public static T Throws<T>(Action code, string message, params object[] args) where T : Exception
        {
            try { code(); }
            catch (Exception e)
            {
                if (e.GetType() == typeof(T)) return (T)e;
                Raise($"預期丟出 {typeof(T).Name}，實際丟出 {e.GetType().Name}：{e.Message}", message, args);
            }
            Raise($"預期丟出 {typeof(T).Name}，實際沒有丟出例外", message, args);
            return null;
        }

        public static void Fail() => Fail(null, null);
        public static void Fail(string message, params object[] args) => Raise("Assert.Fail", message, args);
        public static void Pass(string message = null, params object[] args) { }
    }

    public static class StringAssert
    {
        public static void Contains(string expected, string actual) => Contains(expected, actual, null, null);
        public static void Contains(string expected, string actual, string message, params object[] args)
        {
            if (actual == null || !actual.Contains(expected))
                throw new AssertionException(Fmt(message, args) + $"預期包含 \"{expected}\"，實際 {(actual == null ? "null" : "\"" + actual + "\"")}");
        }
        public static void DoesNotContain(string expected, string actual) => DoesNotContain(expected, actual, null, null);
        public static void DoesNotContain(string expected, string actual, string message, params object[] args)
        {
            if (actual != null && actual.Contains(expected))
                throw new AssertionException(Fmt(message, args) + $"預期不包含 \"{expected}\"，實際 \"{actual}\"");
        }
        static string Fmt(string message, object[] args) =>
            string.IsNullOrEmpty(message) ? "" : "  " + (args != null && args.Length > 0 ? string.Format(message, args) : message) + "\n";
    }
}
