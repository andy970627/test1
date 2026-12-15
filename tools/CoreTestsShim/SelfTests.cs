// 替身本身的檢查：故意會過與故意會失敗的小測試，確認替身不會把失敗當通過。
// dotnet run --project tools/CoreTestsShim -p:Src=<根> -- --selftest
using System;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace CoreTestsShim.SelfTestFixtures
{
    public class MustPass
    {
        int setUpCount;
        [SetUp] public void SetUp() { setUpCount++; }
        [Test] public void IntEqual() => Assert.AreEqual(3, 1 + 2);
        [Test] public void MixedNumeric() { Assert.AreEqual(1, 1L); Assert.AreEqual(2, 2.0f); Assert.AreEqual(0.5f, 0.5d); }
        [Test] public void FloatDelta() => Assert.AreEqual(1f, 1.000001f, 1e-4f);
        [Test] public void NaNEqualsNaN() => Assert.AreEqual(float.NaN, float.NaN);
        [Test] public void Arrays() => Assert.AreEqual(new[] { 1, 2, 3 }, new List<int> { 1, 2, 3 });
        [Test] public void NullEqual() { Assert.AreEqual(null, null); Assert.IsNull(null); Assert.IsNotNull(""); }
        [Test] public void Compare() { Assert.Greater(2, 1); Assert.Less(1f, 2f); Assert.GreaterOrEqual(2.0, 2.0); Assert.LessOrEqual(1L, 1L); }
        [Test] public void Strings() { StringAssert.Contains("b", "abc"); StringAssert.DoesNotContain("z", "abc", "訊息"); Assert.IsNotEmpty("x"); Assert.IsNotEmpty(new[] { 1 }); }
        [Test] public void Throws() { var e = Assert.Throws<InvalidOperationException>(() => throw new InvalidOperationException("x")); Assert.AreEqual("x", e.Message); }
        [Test] public void Same() { var o = new object(); Assert.AreSame(o, o); Assert.AreNotEqual(1, 2); }
        [TestCase(0.5, 0.5f)]
        [TestCase(1, 1f)]
        public void CaseCoerce(float a, float b) => Assert.AreEqual(b, a);
        [Test] public void SetUpRanEachTime() => Assert.Greater(setUpCount, 0);
    }

    public class MustFail
    {
        [Test] public void IntNotEqual() => Assert.AreEqual(3, 4);
        [Test] public void FloatOutsideDelta() => Assert.AreEqual(1f, 1.1f, 1e-3f);
        [Test] public void FloatPrecision() => Assert.AreEqual(0.1d, 0.1f);
        [Test] public void ArraysDiffer() => Assert.AreEqual(new[] { 1, 2 }, new[] { 1, 3 });
        [Test] public void IsTrueFalse() => Assert.IsTrue(false);
        [Test] public void IsFalseTrue() => Assert.IsFalse(true);
        [Test] public void NullNotNull() => Assert.IsNull(new object());
        [Test] public void GreaterFails() => Assert.Greater(1, 1);
        [Test] public void LessOrEqualFails() => Assert.LessOrEqual(2f, 1f);
        [Test] public void ContainsFails() => StringAssert.Contains("z", "abc");
        [Test] public void DoesNotContainFails() => StringAssert.DoesNotContain("a", "abc", "m");
        [Test] public void EmptyFails() => Assert.IsNotEmpty("");
        [Test] public void ThrowsNothing() => Assert.Throws<InvalidOperationException>(() => { });
        [Test] public void ThrowsDerivedIsNotExact() => Assert.Throws<SystemException>(() => throw new InvalidOperationException());
        [Test] public void SameFails() => Assert.AreSame(new object(), new object());
        [Test] public void NotEqualFails() => Assert.AreNotEqual(1, 1L);
        [Test] public void FailCall() => Assert.Fail("故意");
        [Test] public void Crash() => throw new NullReferenceException();
        [TestCase(1, 2f)]
        public void CaseFails(float a, float b) => Assert.AreEqual(b, a);
    }
}

namespace CoreTestsShim
{
    public static class SelfTests
    {
        public static int Run()
        {
            var pass = Runner.RunTypes(new[] { typeof(SelfTestFixtures.MustPass) }, null, false);
            var fail = Runner.RunTypes(new[] { typeof(SelfTestFixtures.MustFail) }, null, false);
            int expectPass = 13, expectFail = 19;
            bool ok = pass.Failures.Count == 0 && pass.Passed == expectPass
                   && fail.Passed == 0 && fail.Failures.Count == expectFail;
            foreach (var f in pass.Failures) Console.WriteLine("應通過卻失敗 " + f);
            Console.WriteLine($"自我檢查：應通過 {pass.Passed}/{expectPass}，應失敗 {fail.Failures.Count}/{expectFail}（誤判通過 {fail.Passed}）");
            Console.WriteLine(ok ? "自我檢查通過" : "自我檢查失敗");
            return ok ? 0 : 1;
        }
    }
}
