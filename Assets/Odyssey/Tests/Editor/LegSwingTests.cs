using NUnit.Framework;

namespace Odyssey.Core.Tests
{
    public class LegSwingTests
    {
        const float Dt = 1f / 60f;

        static LegSwing Walk(float metres, float speed)
        {
            var legs = new LegSwing(1f, 25f);
            for (float d = 0f; d < metres; d += speed * Dt)
                legs.Tick(speed * Dt, Dt);
            return legs;
        }

        [Test]
        public void Standing_LegsHangStraight()
        {
            var legs = new LegSwing(1f, 25f);
            legs.Tick(0f, Dt);
            Assert.AreEqual(0f, legs.Degrees(0.25f), 1e-4f);
        }

        [Test]
        public void Walking_OppositeLegsAlternate_WithinMax()
        {
            var legs = new LegSwing(1f, 25f);
            float widest = 0f;
            for (int i = 0; i < 300; i++)
            {
                legs.Tick(1.5f * Dt, Dt);
                float left = legs.Degrees(0f), right = legs.Degrees(0.5f);
                Assert.AreEqual(-left, right, 0.01f);
                widest = System.Math.Max(widest, System.Math.Abs(left));
            }
            Assert.That(widest, Is.InRange(24f, 25f));
        }

        [Test]
        public void Stopping_LegsReturnToStraight()
        {
            var legs = Walk(3.2f, 1.5f);
            for (int i = 0; i < 30; i++)
                legs.Tick(0f, Dt);
            Assert.AreEqual(0f, legs.Degrees(0.2f), 1e-4f);
        }
    }
}
