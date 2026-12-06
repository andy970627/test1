using UnityEngine;
using UnityEngine.InputSystem;

/// <summary>
/// 蹲姿第一人稱：WASD 慢速移動、滑鼠環顧，並回報本幀發出的聲量。
/// 直接讀 Input System 裝置，不依賴 Action 設定。
/// </summary>
[RequireComponent(typeof(CharacterController))]
public class FirstPersonPlayer : MonoBehaviour
{
    public float walkSpeed = 1.2f;
    public float lookSensitivity = 0.08f;
    public float moveNoise = 0.3f;
    public bool InputEnabled
    {
        get => inputEnabled;
        set
        {
            if (value && !inputEnabled)
                inputEnabledFrame = Time.frameCount;
            inputEnabled = value;
        }
    }
    bool inputEnabled = true;
    // 輸入重新開啟的那一幀（例如按 Esc 關掉暫停選單）：同一下 Esc 已被選單用掉，不再拿來解鎖游標。
    int inputEnabledFrame = -1;

    CharacterController controller;
    Transform cameraTransform;
    float pitch;
    float verticalVelocity;
    bool bodyActive = true;

    public Transform CameraTransform => cameraTransform;
    public Camera Camera { get; private set; }

    /// <summary>本幀有水平位移時為 moveNoise，否則 0。</summary>
    public float CurrentNoise { get; private set; }

    void Awake()
    {
        controller = GetComponent<CharacterController>();
        controller.height = 1.0f;
        controller.radius = 0.3f;
        controller.center = new Vector3(0f, 0.5f, 0f);

        var camGo = new GameObject("PlayerCamera");
        cameraTransform = camGo.transform;
        cameraTransform.SetParent(transform, false);
        cameraTransform.localPosition = new Vector3(0f, 0.85f, 0f);
        camGo.tag = "MainCamera";
        Camera = camGo.AddComponent<Camera>();
        Camera.clearFlags = CameraClearFlags.SolidColor;
        Camera.backgroundColor = Color.black;
        Camera.nearClipPlane = 0.05f;
        Camera.fieldOfView = 70f;
        camGo.AddComponent<AudioListener>();
    }

    void Start() => LockCursor(true);

    /// <summary>額外加在鏡頭上的效果（推巨石時前傾、震動）；預設 0，不影響視角本身。</summary>
    public float FeelPitch { get; set; }
    public Vector3 FeelOffset { get; set; }

    static readonly Vector3 CameraHeight = new(0f, 0.85f, 0f);

    /// <summary>過場用的鏡頭低頭角度（度，正＝往下看）與晃動，疊在一般視角上、不改存下的視角（規格第 31 節 B2）。</summary>
    public float ScenePitch { get; set; }
    public Vector3 SceneShake { get; set; }

    void LateUpdate()
    {
        cameraTransform.localEulerAngles = new Vector3(Mathf.Clamp(pitch + FeelPitch + ScenePitch, -85f, 85f), 0f, 0f);
        cameraTransform.localPosition = CameraHeight + FeelOffset + SceneShake;
    }

    void Update()
    {
        CurrentNoise = 0f;
        var keyboard = Keyboard.current;
        var mouse = Mouse.current;
        if (keyboard == null || mouse == null)
            return;

        // 選單剛被 Esc 關掉、輸入在這一幀重新開啟時，Esc 是選單的，不解鎖游標。
        if (keyboard.escapeKey.wasPressedThisFrame)
        {
            if (inputEnabledFrame != Time.frameCount)
                LockCursor(false);
        }
        // 輸入關閉時（選單、過場）點擊不鎖游標，選單才點得到。
        else if (InputEnabled && mouse.leftButton.wasPressedThisFrame && Cursor.lockState != CursorLockMode.Locked)
            LockCursor(true);

        if (!InputEnabled || !bodyActive)
            return;

        if (Cursor.lockState == CursorLockMode.Locked)
        {
            Vector2 look = mouse.delta.ReadValue() * lookSensitivity;
            transform.Rotate(0f, look.x, 0f);
            pitch = Mathf.Clamp(pitch - look.y, -80f, 80f);
            cameraTransform.localEulerAngles = new Vector3(pitch, 0f, 0f);
        }

        var input = new Vector3(
            (keyboard.dKey.isPressed ? 1f : 0f) - (keyboard.aKey.isPressed ? 1f : 0f),
            0f,
            (keyboard.wKey.isPressed ? 1f : 0f) - (keyboard.sKey.isPressed ? 1f : 0f));
        Vector3 move = transform.TransformDirection(Vector3.ClampMagnitude(input, 1f)) * walkSpeed;

        verticalVelocity = controller.isGrounded ? -1f : verticalVelocity - 9.81f * Time.deltaTime;
        Vector3 before = transform.position;
        move.y = verticalVelocity;
        controller.Move(move * Time.deltaTime);

        Vector3 delta = transform.position - before;
        delta.y = 0f;
        if (delta.sqrMagnitude > 1e-6f)
            CurrentNoise = moveNoise;
    }

    /// <summary>停用／啟用身體（碰撞與移動），不動鏡頭。鑽到羊肚下時停用。</summary>
    public void SetBodyActive(bool active)
    {
        bodyActive = active;
        controller.enabled = active;
    }

    public void Teleport(Vector3 position, float yaw)
    {
        controller.enabled = false;
        transform.SetPositionAndRotation(position, Quaternion.Euler(0f, yaw, 0f));
        pitch = 0f;
        cameraTransform.localEulerAngles = Vector3.zero;
        controller.enabled = bodyActive;
    }

    public void FaceTowards(Vector3 worldPoint)
    {
        Vector3 dir = worldPoint - cameraTransform.position;
        transform.rotation = Quaternion.Euler(0f, Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg, 0f);
        pitch = -Mathf.Asin(dir.normalized.y) * Mathf.Rad2Deg;
        cameraTransform.localEulerAngles = new Vector3(pitch, 0f, 0f);
    }

    static void LockCursor(bool locked)
    {
        Cursor.lockState = locked ? CursorLockMode.Locked : CursorLockMode.None;
        Cursor.visible = !locked;
    }
}
