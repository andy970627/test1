using System;
using System.Collections.Generic;
using System.Numerics;
using Odyssey.Core;

namespace Odyssey.Sim
{
    public sealed class SimConfig
    {
        public DifficultyLevel Difficulty = DifficultyLevel.Normal;
        /// <summary>玩家不用回聲也知道巨人在哪的距離（腳步、呼吸、心跳）。現在遊戲的心跳是 8 m，規格第 31 節 H 的恐懼半徑是 16 m。</summary>
        public float Awareness = 8f;
        public float NightSeconds = DawnClock.DefaultNightSeconds;
        public float Dt = 0.05f;
        /// <summary>躲著的同伴嗚咽，玩家在這個距離內聽得出方向。</summary>
        public float WhimperHearing = 12f;
        /// <summary>降雷後的冷卻秒數（遊戲端 ZeusLaw.ThunderCooldownSeconds）；0＝沒有冷卻，等於冷卻之前的規則。</summary>
        public float ThunderCooldown = ZeusLaw.ThunderCooldownSeconds;
    }

    public enum CrewMode { Hiding, Following, Gone }

    public sealed class SimCrew
    {
        public Vector2 Pos;
        public CrewMode Mode;
        public float NextWhimper;
        public float StepTimer;
        /// <summary>幫忙推石時各自的喘氣計時（跟遊戲 CrewLine 一樣每人一個）。</summary>
        public float PantTimer;
    }

    /// <summary>機器人這一幀想做的事。</summary>
    public struct Intent
    {
        public Vector2? MoveTo;
        public bool Run;
        public PushMode Push;
        /// <summary>站在巨石前不推：用身體頂住。</summary>
        public bool Brace;
        public bool Clap;
        public bool Wedge;
        public Vector2? ShootAt;
        /// <summary>彈弓射出一顆石子到這裡（規格第 31 節 A）。</summary>
        public Vector2? SlingAt;
        /// <summary>彈弓瞄準巨人本人（宙斯法則判定）。</summary>
        public bool SlingAtGiant;
        /// <summary>按住 G 倒酒（按滿 1 秒；遊戲裡可以邊走邊倒，機器人一律站著倒；規格第 34 節 C）。</summary>
        public bool Pour;
    }

    /// <summary>機器人知道的事：只來自回聲照亮、聽得到的距離、嗚咽與禱告聲。</summary>
    public sealed class Perception
    {
        public bool CyclopsKnown;
        public Vector2 CyclopsPos;
        public float CyclopsSeenAt = -999f;
        public Vector2 CyclopsPrevPos;
        public bool Praying;
        public bool WineKnown;
        public readonly HashSet<SimCrew> KnownCrew = new();
        public readonly HashSet<int> KnownStones = new();

        public float SinceSeen(float now) => now - CyclopsSeenAt;
        /// <summary>最近 1.5 秒內知道他在哪。</summary>
        public bool Fresh(float now) => CyclopsKnown && SinceSeen(now) <= 1.5f;
    }

    public sealed class NightResult
    {
        public bool Escaped;
        public FailReason Fail;
        public float Seconds;
        public int Rescued;
        public int CrewLost;
        public int Prayers;
        public float SecondsNear5m;
        public float SecondsKnown;
        public int Claps, Arrows, Wedges, StonesPicked;
        public int Slings, FairHits, Ambushes, ThunderDeaths;
        public int Pours, Drinks;
        /// <summary>降雷後冷卻中打中巨人（判偷襲但不降雷、巨人不受影響）的次數。</summary>
        public int CooldownHits;
        public float MaxOpening;
        public int Guards;
    }

    /// <summary>一夜的模擬：規則全部來自 Odyssey.Core，空間與碰撞是平面近似。</summary>
    public sealed class Night
    {
        public readonly SimConfig Config;
        public readonly Random Rng;
        public readonly CyclopsBrain Brain;
        public readonly BoulderSlide Slide;
        public readonly DawnClock Dawn;
        public readonly PrayerClock Prayer = new();
        public readonly Stamina Stamina = new();
        public readonly Perception Know = new();
        public readonly List<SimCrew> Crew = new();
        public readonly List<Vector2> Stones = new();
        public readonly List<bool> StoneOnFloor = new();

        public Vector2 Player;
        /// <summary>同 EchoPlayer：每夜帶 1 顆，最多 3 顆。</summary>
        public const int MaxStones = 3;
        public int StonesCarried = 1;
        public readonly ZeusThunder Thunder;
        /// <summary>彈弓打中巨人的機率（瞄準誤差、他在動），8 m 內。</summary>
        public const float SlingHitChance = 0.7f, SlingHitRange = 8f;
        /// <summary>馬戎的酒：整場一囊，由 Campaign 傳進來跨夜共用。沒有模擬木樁，所以不用二選一。</summary>
        public readonly WineSkin Wine;
        public readonly Vector2 WineAt;
        public bool CarryingWine;
        /// <summary>同 BlindGameLoop.Wine：拿得到、不靠回聲也會發現酒囊的距離，倒在身前多遠。</summary>
        public const float WineReach = 1.2f, WineSight = 2.5f, PourAhead = 0.8f;
        readonly List<(int Id, Vector2 At, float Left)> puddles = new();
        float pourHeld;
        int nextPuddle;
        public int ArrowsLeft = 3;
        public float Time;
        public bool Running;
        public PushMode Pushing;

        readonly List<(Vector2 At, float Left)> arrows = new();
        readonly List<(Vector2 At, float Left)> rocks = new();
        float stepTimer, wedgeTimer;
        /// <summary>雷鳴過場（遊戲端 ZeusThunderScene 2.5 秒，與定身同長）結束的時間：之前打中巨人不判定。</summary>
        float thunderFrozenUntil = -1f;
        /// <summary>助推者每人幾秒喘一聲（CrewLine.HelpPantSeconds）。</summary>
        public const float HelperPantSeconds = 2f;
        bool prayJolt3, prayJolt6;
        CyclopsState lastState;
        readonly NightResult result = new();

        public Night(SimConfig config, int seed, DecoyMemory memory, IReadOnlyList<Vector2> crewSpots, int crewCount, IReadOnlyList<Vector2> stoneSpots,
            WineSkin wine = null, Vector2 wineAt = default)
        {
            Wine = wine;
            WineAt = wineAt;
            Config = config;
            Rng = new Random(seed);
            Thunder = new ZeusThunder(config.ThunderCooldown);
            Brain = new CyclopsBrain(CaveMap.CyclopsSeat, memory, Rng.NextDouble) { Level = config.Difficulty };
            Slide = new BoulderSlide(Rng.NextDouble);
            Dawn = new DawnClock(config.NightSeconds);
            Prayer.NewNight(Rng.NextDouble);
            Player = CaveMap.PlayerSpawn;
            for (int i = 0; i < crewCount && i < crewSpots.Count; i++)
                Crew.Add(new SimCrew { Pos = crewSpots[i], Mode = CrewMode.Hiding, NextWhimper = 15f + (float)Rng.NextDouble() * 15f });
            foreach (var s in stoneSpots)
            {
                Stones.Add(s);
                StoneOnFloor.Add(true);
            }
            lastState = Brain.State;
            Brain.Drank += id =>
            {
                puddles.RemoveAll(p => p.Id == id);
                result.Drinks++;
            };
        }

        public IEnumerable<SimCrew> Followers()
        {
            foreach (var c in Crew)
                if (c.Mode == CrewMode.Following)
                    yield return c;
        }

        public bool AtBoulder => Vector2.Distance(Player, CaveMap.PushPoint) <= CaveMap.PushReach;

        /// <summary>跑完一夜；bot 每幀決定要做什麼。</summary>
        public NightResult Run(IBot bot)
        {
            bot.NewNight(this);
            float dt = Config.Dt;
            while (true)
            {
                Time += dt;
                Dawn.Tick(dt);
                if (Dawn.IsDawn)
                    return Finish(false, FailReason.Dawn);

                UpdatePerception();
                Intent intent = bot.Decide(this);
                ApplyIntent(intent, dt);
                if (result.Escaped)
                    return result;

                UpdateCrew(dt);
                UpdatePrayer();
                UpdateBoulder(dt);
                UpdateProjectiles(dt);
                UpdateWine(dt);

                var crewPos = new List<Vector2>();
                var crewRefs = new List<SimCrew>();
                foreach (var c in Crew)
                    if (c.Mode != CrewMode.Gone)
                    {
                        crewPos.Add(c.Pos);
                        crewRefs.Add(c);
                    }
                CyclopsTick tick = Brain.Tick(dt, Player, crewPos);
                if (tick.Player != FailReason.None)
                    return Finish(false, tick.Player);
                if (tick.EatenCrew >= 0)
                    LoseCrew(crewRefs[tick.EatenCrew]);
                if (tick.RockReleased)
                    rocks.Add((tick.RockTarget, CyclopsBrain.FlightSeconds));
                if (tick.PullWedge && Slide.GiantPull())
                    AddFloorStone(CaveMap.PushPoint + new Vector2(0f, -0.6f));
                if (Brain.State == CyclopsState.Guard && lastState != CyclopsState.Guard)
                    result.Guards++;
                lastState = Brain.State;

                foreach (var r in rocks)
                    if (r.Left <= 0f && CyclopsBrain.RockHits(r.At, Player))
                        return Finish(false, FailReason.Crushed);
                rocks.RemoveAll(r => r.Left <= 0f);

                float d = Vector2.Distance(Player, Brain.Position);
                if (d <= 5f)
                    result.SecondsNear5m += dt;
                if (Know.Fresh(Time))
                    result.SecondsKnown += dt;
                result.MaxOpening = Math.Max(result.MaxOpening, Slide.Opening);
            }
        }

        NightResult Finish(bool escaped, FailReason reason)
        {
            result.Escaped = escaped;
            result.Fail = reason;
            result.Seconds = Time;
            return result;
        }

        void UpdatePerception()
        {
            Know.Praying = Brain.State == CyclopsState.Pray;
            if (Vector2.Distance(Player, Brain.Position) <= Config.Awareness)
                SeeCyclops();
            if (Wine != null && Vector2.Distance(Player, WineAt) <= WineSight)
                Know.WineKnown = true;
        }

        void SeeCyclops()
        {
            Know.CyclopsPrevPos = Know.CyclopsKnown ? Know.CyclopsPos : Brain.Position;
            Know.CyclopsKnown = true;
            Know.CyclopsPos = Brain.Position;
            Know.CyclopsSeenAt = Time;
        }

        /// <summary>每發出一個聲音就通知（測試用來數聲音）。</summary>
        public event Action<SoundKind, Vector2> Emitted;

        /// <summary>發出聲音：巨人可能聽到；會照亮的聲音讓玩家看到那一圈裡的東西。</summary>
        public void Emit(SoundKind kind, Vector2 at, float scale = 1f)
        {
            Emitted?.Invoke(kind, at);
            SoundEvent e = SoundRules.Create(kind, at, Time, null, scale);
            Brain.Hear(e);
            if (!SoundRules.Lights(kind))
                return;
            float r = SoundRules.Radius(e.Loudness);
            if (Vector2.Distance(at, Brain.Position) <= r)
                SeeCyclops();
            if (Wine != null && Vector2.Distance(at, WineAt) <= r)
                Know.WineKnown = true;
            foreach (var c in Crew)
                if (c.Mode == CrewMode.Hiding && Vector2.Distance(at, c.Pos) <= r)
                    Know.KnownCrew.Add(c);
            for (int i = 0; i < Stones.Count; i++)
                if (StoneOnFloor[i] && Vector2.Distance(at, Stones[i]) <= r)
                    Know.KnownStones.Add(i);
        }

        void ApplyIntent(Intent it, float dt)
        {
            braceThisFrame = it.Brace;
            if (it.Clap)
            {
                Emit(SoundKind.Clap, Player);
                result.Claps++;
            }
            if ((it.SlingAt.HasValue || it.SlingAtGiant) && StonesCarried > 0)
                Sling(it);
            if (it.ShootAt is Vector2 aim && ArrowsLeft > 0)
            {
                ArrowsLeft--;
                result.Arrows++;
                Emit(SoundKind.Twang, Player);
                float flight = Vector2.Distance(Player, aim) / 25f;
                arrows.Add((CaveMap.Clamp(aim), flight));
            }

            if (it.Pour && CarryingWine)
            {
                Pushing = PushMode.None;
                Running = Stamina.Tick(dt, false);
                stepTimer = wedgeTimer = 0f;
                pourHeld += dt;
                if (pourHeld >= WineSkin.PourHoldSeconds)
                    Pour(it.MoveTo);
                return;
            }
            pourHeld = 0f;

            Pushing = PushMode.None;
            bool atBoulder = AtBoulder;
            if (it.Wedge && atBoulder && StonesCarried > 0)
            {
                wedgeTimer += dt;
                if (wedgeTimer >= 0.6f)
                {
                    wedgeTimer = 0f;
                    StonesCarried--;
                    Slide.AddStoneWedge();
                    Emit(SoundKind.Wedge, CaveMap.PushPoint);
                    result.Wedges++;
                }
                Running = Stamina.Tick(dt, false);
                return;
            }
            wedgeTimer = 0f;

            if (it.Push != PushMode.None && atBoulder)
            {
                Pushing = it.Push;
                Running = Stamina.Tick(dt, false);
                stepTimer = 0f;
            }
            else if (it.MoveTo is Vector2 goal && Vector2.Distance(goal, Player) > 0.05f)
            {
                Running = Stamina.Tick(dt, it.Run);
                float speed = Running ? 4f : 1.5f;
                Vector2 dir = Vector2.Normalize(goal - Player);
                float step = Math.Min(speed * dt, Vector2.Distance(goal, Player));
                Player = CaveMap.Clamp(Player + dir * step);
                stepTimer += dt;
                if (stepTimer >= (Running ? 0.35f : 0.6f))
                {
                    stepTimer = 0f;
                    Emit(Running ? SoundKind.Run : SoundKind.Step, Player);
                }
            }
            else
            {
                Running = Stamina.Tick(dt, false);
                stepTimer = 0f;
            }
            if (Stamina.PantDue(dt))
                Emit(SoundKind.Pant, Player);

            PickUpStones();
            Recruit();
            if (Wine != null && !Wine.Empty && !CarryingWine && Vector2.Distance(Player, WineAt) <= WineReach)
                CarryingWine = true;

            if (Slide.IsOpen && Vector2.Distance(Player, CaveMap.GapPoint) <= CaveMap.PushReach && it.MoveTo is Vector2 g && Vector2.Distance(g, CaveMap.GapPoint) < 0.5f)
            {
                int rescued = 0;
                foreach (var f in Followers())
                    rescued++;
                result.Rescued = rescued;
                result.Escaped = true;
                result.Seconds = Time;
            }
        }

        /// <summary>站在巨石前沒推、bot 選擇頂住。</summary>
        bool braceThisFrame;

        /// <summary>
        /// 彈弓：出手的「啪」先發（巨人聽得到、照亮你身邊），再看石子打到哪裡。
        /// 瞄準巨人且打中時，用真正的 ZeusLaw 判定：正面出手他踉蹌；偷襲則雷鳴（他先定身、再衝過來，死一名跟隨者或巨石滑回）。
        /// 跟遊戲 BlindGameLoop.Zeus 一致：雷鳴過場中的命中不判定；雷鳴定身與之後的衝刺中出手一律算偷襲（期末修正總表 #2、#5）。
        /// </summary>
        void Sling(Intent it)
        {
            StonesCarried--;
            result.Slings++;
            Emit(SoundKind.SnapShot, Player);
            if (it.SlingAtGiant)
            {
                if (Vector2.Distance(Player, Brain.Position) > SlingHitRange || Rng.NextDouble() >= SlingHitChance)
                {
                    AddFloorStone(CaveMap.Clamp(Brain.Position + new Vector2(1.5f, 0f)));
                    Emit(SoundKind.Stone, CaveMap.Clamp(Brain.Position + new Vector2(1.5f, 0f)));
                    return;
                }
                if (Time < thunderFrozenUntil)
                {
                    AddFloorStone(Brain.Position);
                    return;
                }
                ZeusVerdict v = ZeusLaw.Judge(Brain, true);
                // 降雷後的冷卻中（遊戲端同一個 ZeusThunder.Resolve）：不降雷、巨人照原本的衝刺，石子落在他腳邊。
                if (Thunder.Resolve(v, Time, Brain.ThunderDriven) == ZeusHitOutcome.CooldownHit)
                {
                    result.CooldownHits++;
                    AddFloorStone(Brain.Position);
                    return;
                }
                if (v == ZeusVerdict.Fair)
                {
                    Brain.Stagger(Player);
                    result.FairHits++;
                }
                else
                {
                    result.Ambushes++;
                    int followers = 0;
                    SimCrew last = null;
                    foreach (var f in Followers())
                    {
                        followers++;
                        last = f;
                    }
                    ThunderStrike strike = Thunder.Strike(followers, Time);
                    // 雷鳴定身：2.5 秒不動、聽不到，結束時不算聽見你、直接衝向這裡（遊戲端過場播完的 Charge 也是同一點）。
                    Brain.ThunderStun(Player);
                    thunderFrozenUntil = Time + CyclopsBrain.StaggerSeconds;
                    if (strike.Penalty == ThunderPenalty.KillFollower && last != null)
                    {
                        LoseCrew(last);
                        result.ThunderDeaths++;
                    }
                    else
                        Slide.Jolt(BoulderSlide.FullOpen);
                }
                AddFloorStone(Brain.Position);
                return;
            }
            Vector2 at = CaveMap.Clamp(it.SlingAt.Value);
            AddFloorStone(at);
            Emit(SoundKind.Stone, at);
        }

        /// <summary>倒在面向的那一邊（bot 用 MoveTo 指方向，沒指就倒在腳邊）。</summary>
        void Pour(Vector2? toward)
        {
            pourHeld = 0f;
            Wine.Pour();
            CarryingWine = !Wine.Empty;
            result.Pours++;
            Vector2 at = Player;
            if (toward is Vector2 t && Vector2.Distance(t, Player) > 0.05f)
                at = CaveMap.Clamp(Player + Vector2.Normalize(t - Player) * PourAhead);
            puddles.Add((nextPuddle++, at, WineSkin.ScentSeconds));
            Emit(SoundKind.Pour, at);
        }

        void UpdateWine(float dt)
        {
            for (int i = puddles.Count - 1; i >= 0; i--)
            {
                var p = puddles[i];
                p.Left -= dt;
                if (p.Left <= 0f)
                {
                    puddles.RemoveAt(i);
                    continue;
                }
                puddles[i] = p;
                Brain.Smell(p.Id, p.At);
            }
        }

        void PickUpStones()
        {
            for (int i = 0; i < Stones.Count; i++)
                if (StonesCarried < MaxStones && StoneOnFloor[i] && Vector2.Distance(Player, Stones[i]) <= CaveMap.PickupReach)
                {
                    StoneOnFloor[i] = false;
                    Know.KnownStones.Remove(i);
                    StonesCarried++;
                    result.StonesPicked++;
                }
        }

        void AddFloorStone(Vector2 at)
        {
            Stones.Add(at);
            StoneOnFloor.Add(true);
            Know.KnownStones.Add(Stones.Count - 1);
        }

        void Recruit()
        {
            foreach (var c in Crew)
                if (c.Mode == CrewMode.Hiding && Vector2.Distance(Player, c.Pos) <= CaveMap.CrewReach)
                {
                    c.Mode = CrewMode.Following;
                    Know.KnownCrew.Remove(c);
                }
        }

        void UpdateCrew(float dt)
        {
            Vector2 leader = Player;
            foreach (var c in Crew)
            {
                if (c.Mode == CrewMode.Hiding)
                {
                    if (Time >= c.NextWhimper)
                    {
                        c.NextWhimper = Time + 15f + (float)Rng.NextDouble() * 15f;
                        Emit(SoundKind.Whimper, c.Pos);
                        if (Vector2.Distance(Player, c.Pos) <= Config.WhimperHearing)
                            Know.KnownCrew.Add(c);
                    }
                    continue;
                }
                if (c.Mode != CrewMode.Following)
                    continue;
                // 一個跟一個，間隔 1 m（FollowTrail.Spacing）。
                Vector2 to = leader - c.Pos;
                float dist = to.Length();
                if (dist > 1f)
                {
                    float speed = (Running ? 4f : 1.5f) * 1.2f;
                    float step = Math.Min(speed * dt, dist - 1f);
                    c.Pos += to / dist * step;
                    c.StepTimer += dt;
                    if (c.StepTimer >= (Running ? 0.35f : 0.6f))
                    {
                        c.StepTimer = 0f;
                        Emit(Running ? SoundKind.Run : SoundKind.Step, c.Pos);
                    }
                }
                else
                    c.StepTimer = 0f;
                leader = c.Pos;
            }
        }

        void UpdatePrayer()
        {
            if (Brain.State != CyclopsState.Pray)
            {
                prayJolt3 = prayJolt6 = false;
                if (Prayer.Ready(Dawn.Elapsed) && Brain.TryPray())
                {
                    Prayer.Done(Dawn.Elapsed);
                    result.Prayers++;
                }
                return;
            }
            // 禱告震動：第 3、6 秒巨石各往回滑 0.05 m。
            if (!prayJolt3 && Brain.StateElapsed >= 3f)
            {
                prayJolt3 = true;
                Slide.Jolt(0.05f);
            }
            if (!prayJolt6 && Brain.StateElapsed >= 6f)
            {
                prayJolt6 = true;
                Slide.Jolt(0.05f);
            }
        }

        void UpdateBoulder(float dt)
        {
            bool braced = AtBoulder && Pushing == PushMode.None && braceThisFrame;
            // 規格第 32 節：機器人從石面中間正對著推；3 m 內的跟隨者（最多 4 人）一起推。
            // 跟遊戲 CrewLine 一樣：每位助推者各自計時，每 2 秒在自己的位置喘一聲（4 人＝每 2 秒 4 聲，期末修正總表 #5）。
            int helpers = 0;
            if (Pushing != PushMode.None)
                foreach (var f in Followers())
                    if (helpers < PushContact.MaxHelpers && Vector2.Distance(f.Pos, Player) <= 3f)
                    {
                        helpers++;
                        f.PantTimer += dt;
                        if (f.PantTimer >= HelperPantSeconds)
                        {
                            f.PantTimer = 0f;
                            Emit(SoundKind.Pant, f.Pos);
                        }
                    }
            PushContact contact = Pushing != PushMode.None ? PushContact.Evaluate(0f, 1f, helpers) : PushContact.Neutral;
            BoulderNoise n = Slide.Tick(dt, Pushing, false, braced, contact);
            if (n.Grind && !n.Catch)
                Emit(SoundKind.Grind, CaveMap.PushPoint, contact.NoiseMultiplier);
            if (n.Heavy || n.Catch)
                Emit(SoundKind.Boulder, CaveMap.PushPoint);
            if (n.Slip)
                Emit(SoundKind.Slip, CaveMap.PushPoint);
        }

        void UpdateProjectiles(float dt)
        {
            for (int i = arrows.Count - 1; i >= 0; i--)
            {
                var a = arrows[i];
                a.Left -= dt;
                if (a.Left <= 0f)
                {
                    Emit(SoundKind.Arrow, a.At);
                    arrows.RemoveAt(i);
                }
                else
                    arrows[i] = a;
            }
            for (int i = 0; i < rocks.Count; i++)
            {
                var r = rocks[i];
                r.Left -= dt;
                rocks[i] = r;
                if (r.Left <= 0f)
                    foreach (var c in Crew)
                        if (c.Mode != CrewMode.Gone && CyclopsBrain.RockHits(r.At, c.Pos))
                            LoseCrew(c);
            }
        }

        void LoseCrew(SimCrew c)
        {
            c.Mode = CrewMode.Gone;
            Know.KnownCrew.Remove(c);
            result.CrewLost++;
        }
    }
}
