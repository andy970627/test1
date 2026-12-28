using System.Collections;
using Odyssey.Core;
using UnityEngine;

/// <summary>
/// 躲在洞裡的一名同伴：躲著時每 15～30 秒嗚咽一聲（淡綠聲波），玩家帶走後跟在隊伍裡，
/// 按 F 可以原地蹲下不出聲。被巨人抓到先被拉離地面再消失，被岩石砸到就倒下消失。
/// </summary>
public class CrewMember : MonoBehaviour
{
    public enum Mode { Hiding, Following, Crouching }

    const float MinWhimper = 15f, MaxWhimper = 30f;
    const float StrideMeters = 1.3f;
    const float SwingDegrees = 26f;
    const float RiseSeconds = 0.25f;
    // 兩個姿勢差約兩成高，各讓一半，換的那一刻才不會跳。
    const float StretchToSwap = 0.11f;
    const float LiftSeconds = 0.8f, LiftMeters = 1.8f;

    readonly Transform[] legs = new Transform[2];
    readonly LegSwing swing = new(StrideMeters, SwingDegrees);
    Transform squat, walk;
    Vector3 lastPosition;
    Vector3 turnedAt;
    CapsuleCollider hitBox;
    float risen;

    System.Random rng;
    AudioSource voice;
    float nextWhimper;
    bool dying;

    public Mode Current { get; private set; }
    public bool Alive => !dying;

    public void Init(Vector3 hidePos, int seed)
    {
        rng = new System.Random(seed);
        BuildBody();
        hitBox = Arrow.AddHitBox(gameObject, Vector3.up * 0.6f, 1.2f, 0.35f);
        voice = gameObject.AddComponent<AudioSource>();
        voice.clip = ProceduralAudio.Gasp();
        voice.spatialBlend = 1f;
        voice.rolloffMode = AudioRolloffMode.Linear;
        voice.minDistance = 0.5f;
        voice.maxDistance = 6f;
        voice.volume = 0.3f;
        voice.playOnAwake = false;

        transform.position = Ground(hidePos);
        transform.rotation = Quaternion.Euler(0f, (float)rng.NextDouble() * 360f, 0f);
        lastPosition = turnedAt = transform.position;
        Current = Mode.Hiding;
        nextWhimper = Time.time + Range(MinWhimper, MaxWhimper);
    }

    public void Follow() => Current = Mode.Following;
    public void Crouch() => Current = Mode.Crouching;

    /// <summary>移到隊伍裡的位置（貼地、面向前進方向）。</summary>
    public void MoveTo(Vector3 p)
    {
        transform.position = Ground(p);
        // 走滿 1 公分才轉向；用累積的距離，畫面更新再快也轉得到。
        Vector3 to = p - turnedAt;
        to.y = 0f;
        if (to.sqrMagnitude > 1e-4f)
        {
            transform.rotation = Quaternion.LookRotation(to);
            turnedAt = p;
        }
    }

    /// <summary>站定推石時面向石頭。</summary>
    public void Face(Vector3 direction) => transform.rotation = Quaternion.LookRotation(direction);

    /// <param name="lifted">被巨人抓起來吃掉；false 是被岩石砸到。</param>
    public void Kill(bool lifted)
    {
        if (dying)
            return;
        dying = true;
        hitBox.enabled = false;
        StartCoroutine(lifted ? LiftAndVanish() : FallAndVanish());
    }

    void Update()
    {
        if (!dying)
            Animate(Time.deltaTime);
        if (dying || Current != Mode.Hiding || Time.time < nextWhimper)
            return;
        nextWhimper = Time.time + Range(MinWhimper, MaxWhimper);
        voice.pitch = Range(0.9f, 1.1f);
        voice.Play();
        SoundBus.Emit(SoundKind.Whimper, transform.position + Vector3.up * 0.6f);
    }

    /// <summary>消失的動作做到一半就換場時，協程會中斷；直接清掉，不留在半空。</summary>
    void OnDisable()
    {
        if (dying)
            Destroy(gameObject);
    }

    /// <summary>被拉起來：腳離地、兩腿亂踢，拉到半空就不見。</summary>
    IEnumerator LiftAndVanish()
    {
        risen = 1f;
        ShowPose();
        Vector3 start = transform.position;
        for (float t = 0f; t < LiftSeconds; t += Time.deltaTime)
        {
            float up = t / LiftSeconds;
            transform.position = start + Vector3.up * (LiftMeters * up * up);
            for (int i = 0; i < legs.Length; i++)
                legs[i].localRotation = Quaternion.Euler(Mathf.Sin(t * 22f + i * Mathf.PI) * 35f, 0f, 0f);
            yield return null;
        }
        Destroy(gameObject);
    }

    IEnumerator FallAndVanish()
    {
        Quaternion start = transform.rotation;
        Quaternion end = start * Quaternion.Euler(80f, 0f, 0f);
        for (float t = 0f; t < 0.6f; t += Time.deltaTime)
        {
            transform.rotation = Quaternion.Slerp(start, end, t / 0.6f);
            yield return null;
        }
        Destroy(gameObject);
    }

    static Vector3 Ground(Vector3 p) => new(p.x, CaveBuilder.GroundHeight(p), p.z);

    float Range(float min, float max) => min + (float)rng.NextDouble() * (max - min);

    /// <summary>兩個姿勢各一組：蹲著抱膝、半蹲前進（兩條腿分開才擺得動）。</summary>
    void BuildBody()
    {
        squat = Pose("Squat", PropMeshes.CrewSquatTunic, PropMeshes.CrewSquatSkin, PropMeshes.CrewSquatHair, PropMeshes.CrewSquatBelt);
        walk = Pose("Walk", PropMeshes.CrewWalkTunic, PropMeshes.CrewWalkSkin, PropMeshes.CrewWalkHair, PropMeshes.CrewWalkBelt);
        for (int i = 0; i < legs.Length; i++)
        {
            var hip = new Vector3((i == 0 ? -1f : 1f) * CrewShapes.HipSide, CrewShapes.HipHeight, CrewShapes.HipForward);
            legs[i] = PropMeshes.Part(walk, "Leg", PropMeshes.CrewWalkLeg, OdysseyPalette.CrewSkin, hip, Vector3.one);
        }
        ShowPose();
    }

    Transform Pose(string name, Mesh tunic, Mesh skin, Mesh hair, Mesh belt)
    {
        var root = new GameObject(name).transform;
        root.SetParent(transform, false);
        PropMeshes.Part(root, "Tunic", tunic, OdysseyPalette.Linen, Vector3.zero, Vector3.one);
        PropMeshes.Part(root, "Skin", skin, OdysseyPalette.CrewSkin, Vector3.zero, Vector3.one);
        PropMeshes.Part(root, "Hair", hair, OdysseyPalette.CrewHair, Vector3.zero, Vector3.one);
        PropMeshes.Part(root, "Belt", belt, OdysseyPalette.CrewLeather, Vector3.zero, Vector3.one);
        return root;
    }

    /// <summary>腿照走過的距離擺；起身、蹲下時身體先拉高或壓低再換姿勢。</summary>
    void Animate(float dt)
    {
        Vector3 step = transform.position - lastPosition;
        step.y = 0f;
        lastPosition = transform.position;
        swing.Tick(step.magnitude, dt);
        risen = Mathf.MoveTowards(risen, Current == Mode.Following ? 1f : 0f, dt / RiseSeconds);
        ShowPose();
        for (int i = 0; i < legs.Length; i++)
            legs[i].localRotation = Quaternion.Euler(-swing.Degrees(i * 0.5f), 0f, 0f);
    }

    void ShowPose()
    {
        bool up = risen > 0.5f;
        squat.gameObject.SetActive(!up);
        walk.gameObject.SetActive(up);
        squat.localScale = new Vector3(1f, 1f + StretchToSwap * 2f * risen, 1f);
        walk.localScale = new Vector3(1f, 1f - StretchToSwap * 2f * (1f - risen), 1f);
    }
}
