using System.IO;
using TMPro;
using UnityEditor;
using UnityEngine.TextCore.LowLevel;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class LoopFailScreenBuilder
{
    const string PrefabDir = "Assets/UI/LoopFail";
    const string PrefabPath = PrefabDir + "/LoopFailScreen.prefab";
    /// <summary>專案內附的思源黑體（OFL），網頁版沒有系統中文字型，靠它顯示中文。</summary>
    const string CjkFontSourcePath = "Assets/Odyssey/Resources/Fonts/NotoSansTC-Regular.otf";
    const string CjkFontAssetPath = PrefabDir + "/NotoSansTC-Regular SDF.asset";
    /// <summary>Play() 用的預設標題（「第 N 年／被吹回島上」）。</summary>
    const string DefaultTitle = "被吹回島上";

    [MenuItem("Odyssey/UI/Create Loop Fail Screen")]
    static void Create()
    {
        if (!EnsureTmpEssentials("Odyssey/UI/Create Loop Fail Screen"))
            return;

        // 已有 prefab 就沿用（編輯器裡調過的時間、文字、字型都保留），只補空著的標題與中文字型。
        var prefab = EnsurePrefab();
        var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
        Undo.RegisterCreatedObjectUndo(instance, "Create Loop Fail Screen");
        EditorSceneManager.MarkSceneDirty(instance.scene);
        Selection.activeGameObject = instance;
        Debug.Log($"LoopFailScreenBuilder: 已把 {PrefabPath} 放進目前場景。");
    }

    /// <summary>TMP Essential Resources 不存在時匯入它並回傳 false（匯入是非同步的，需要再執行一次選單）。</summary>
    public static bool EnsureTmpEssentials(string menuName)
    {
        if (AssetDatabase.IsValidFolder("Assets/TextMesh Pro"))
            return true;
        TMP_PackageResourceImporter.ImportResources(true, false, false);
        Debug.Log($"已匯入 TMP Essential Resources，等匯入完成後請再執行一次 {menuName}。");
        return false;
    }

    /// <summary>回傳既有的 prefab（不覆寫，只補空著的標題與中文字型），沒有就建一個。</summary>
    public static GameObject EnsurePrefab()
    {
        var existing = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
        if (existing == null)
            return BuildPrefab();
        FillMissingDefaults(existing);
        return existing;
    }

    /// <summary>
    /// 既有 prefab 的標題文字是空的、或沒指定中文字型時補上；其他欄位一律不動。
    /// 中文字型取不到時不算要補（EnsureCjkFontAsset 會印出缺哪個檔、怎麼補），沒有東西真的補上就不重存 prefab。
    /// </summary>
    static void FillMissingDefaults(GameObject prefab)
    {
        var screen = prefab.GetComponent<LoopFailScreen>();
        if (screen == null)
            return;
        bool needTitle;
        bool needFont;
        using (var so = new SerializedObject(screen))
        {
            var title = so.FindProperty("titleText").objectReferenceValue as TMP_Text;
            needTitle = title != null && string.IsNullOrEmpty(title.text);
            needFont = so.FindProperty("cjkFont").objectReferenceValue == null;
        }
        // 先取得字型再決定要不要開 prefab：取不到就當成不補，免得每次都重存 prefab。
        TMP_FontAsset font = needFont ? EnsureCjkFontAsset() : null;
        bool fillFont = font != null;
        if (!needTitle && !fillFont)
            return;

        var root = PrefabUtility.LoadPrefabContents(PrefabPath);
        try
        {
            using var contents = new SerializedObject(root.GetComponent<LoopFailScreen>());
            bool fillTitle = false;
            if (needTitle && contents.FindProperty("titleText").objectReferenceValue is TMP_Text t)
            {
                t.text = DefaultTitle;
                EditorUtility.SetDirty(t);
                fillTitle = true;
            }
            if (fillFont)
                contents.FindProperty("cjkFont").objectReferenceValue = font;
            if (!fillTitle && !fillFont)
                return;
            contents.ApplyModifiedPropertiesWithoutUndo();
            PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            Debug.Log($"LoopFailScreenBuilder: 已補上 {PrefabPath} 空著的{(fillTitle ? "標題" : "")}{(fillTitle && fillFont ? "與" : "")}{(fillFont ? "中文字型" : "")}。");
        }
        finally
        {
            PrefabUtility.UnloadPrefabContents(root);
        }
    }

    /// <summary>
    /// 用專案內附的思源黑體建一個動態 TMP 字型（用到的字才進字圖），存成資產給 prefab 的 cjkFont 用；已存在就沿用。
    /// 原始字型找不到時回傳 null，執行期 LoopFailScreen 會退回 OdysseyFonts.Cjk。
    /// </summary>
    static TMP_FontAsset EnsureCjkFontAsset()
    {
        var existing = AssetDatabase.LoadAssetAtPath<TMP_FontAsset>(CjkFontAssetPath);
        if (existing != null)
            return existing;
        var source = AssetDatabase.LoadAssetAtPath<Font>(CjkFontSourcePath);
        if (source == null)
        {
            Debug.LogWarning($"LoopFailScreenBuilder: 找不到原始字型 {CjkFontSourcePath}，沒有建立 {CjkFontAssetPath}，prefab 的 cjkFont 維持空的（執行期改用 OdysseyFonts.Cjk）。要補：把 NotoSansTC-Regular.otf 放回 {CjkFontSourcePath}（Font 匯入設定要勾 Include Font Data），或自己建好 TMP 字型存到 {CjkFontAssetPath}，再執行一次「Odyssey/UI/Create Loop Fail Screen」。");
            return null;
        }
        var fontAsset = TMP_FontAsset.CreateFontAsset(source, 90, 9, GlyphRenderMode.SDFAA, 1024, 1024, AtlasPopulationMode.Dynamic, true);
        if (fontAsset == null)
        {
            Debug.LogWarning($"LoopFailScreenBuilder: {CjkFontSourcePath} 讀得到，但 TMP_FontAsset.CreateFontAsset 建不出字型，prefab 的 cjkFont 維持空的（執行期改用 OdysseyFonts.Cjk）。要補：在 Window > TextMeshPro > Font Asset Creator 用這支字型手動建一個存到 {CjkFontAssetPath}，再執行一次「Odyssey/UI/Create Loop Fail Screen」。");
            return null;
        }
        fontAsset.name = Path.GetFileNameWithoutExtension(CjkFontAssetPath);
        AssetDatabase.CreateAsset(fontAsset, CjkFontAssetPath);
        // 字圖與材質要存成子資產，不然重開專案後字型會失去貼圖。
        foreach (var atlas in fontAsset.atlasTextures)
        {
            atlas.name = fontAsset.name + " Atlas";
            AssetDatabase.AddObjectToAsset(atlas, fontAsset);
        }
        fontAsset.material.name = fontAsset.name + " Material";
        AssetDatabase.AddObjectToAsset(fontAsset.material, fontAsset);
        AssetDatabase.SaveAssets();
        return fontAsset;
    }

    static GameObject BuildPrefab()
    {
        var root = new GameObject("LoopFailScreen", typeof(RectTransform));
        root.layer = LayerMask.NameToLayer("UI");
        var canvas = root.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 100;
        var scaler = root.AddComponent<UnityEngine.UI.CanvasScaler>();
        scaler.uiScaleMode = UnityEngine.UI.CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1920, 1080);
        scaler.matchWidthOrHeight = 0.5f;
        root.AddComponent<UnityEngine.UI.GraphicRaycaster>();
        var screenGroup = root.AddComponent<CanvasGroup>();
        screenGroup.interactable = false;

        var blackout = CreateChild("Blackout", root.transform);
        Stretch(blackout);
        var blackoutImage = blackout.gameObject.AddComponent<UnityEngine.UI.Image>();
        blackoutImage.color = Color.black;

        var content = CreateChild("Content", root.transform);
        content.anchorMin = content.anchorMax = content.pivot = new Vector2(0.5f, 0.5f);
        content.sizeDelta = new Vector2(1200, 400);
        var contentGroup = content.gameObject.AddComponent<CanvasGroup>();
        contentGroup.interactable = false;
        contentGroup.blocksRaycasts = false;
        var layout = content.gameObject.AddComponent<UnityEngine.UI.VerticalLayoutGroup>();
        layout.childAlignment = TextAnchor.MiddleCenter;
        layout.spacing = 24;
        layout.childControlWidth = true;
        layout.childControlHeight = true;
        layout.childForceExpandWidth = true;
        layout.childForceExpandHeight = false;

        var yearText = CreateText("YearText", content, "", 40, new Color32(0x8A, 0x9B, 0xA8, 0xFF));
        var titleText = CreateText("TitleText", content, DefaultTitle, 72, new Color32(0xD9, 0xD4, 0xC7, 0xFF));
        var subtitleText = CreateText("SubtitleText", content, "", 28, new Color32(0x80, 0x80, 0x80, 0xFF));

        var screen = root.AddComponent<LoopFailScreen>();
        using (var so = new SerializedObject(screen))
        {
            so.FindProperty("screenGroup").objectReferenceValue = screenGroup;
            so.FindProperty("contentGroup").objectReferenceValue = contentGroup;
            so.FindProperty("yearText").objectReferenceValue = yearText;
            so.FindProperty("titleText").objectReferenceValue = titleText;
            so.FindProperty("subtitleText").objectReferenceValue = subtitleText;
            so.FindProperty("cjkFont").objectReferenceValue = EnsureCjkFontAsset();
            so.ApplyModifiedPropertiesWithoutUndo();
        }

        Directory.CreateDirectory(PrefabDir);
        var prefab = PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
        Object.DestroyImmediate(root);
        return prefab;
    }

    static RectTransform CreateChild(string name, Transform parent)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.layer = LayerMask.NameToLayer("UI");
        var rt = (RectTransform)go.transform;
        rt.SetParent(parent, false);
        return rt;
    }

    static void Stretch(RectTransform rt)
    {
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = rt.offsetMax = Vector2.zero;
    }

    static TextMeshProUGUI CreateText(string name, Transform parent, string text, float size, Color color)
    {
        var rt = CreateChild(name, parent);
        var tmp = rt.gameObject.AddComponent<TextMeshProUGUI>();
        tmp.text = text;
        tmp.fontSize = size;
        tmp.color = color;
        tmp.alignment = TextAlignmentOptions.Center;
        tmp.textWrappingMode = TextWrappingModes.NoWrap;
        tmp.raycastTarget = false;
        return tmp;
    }
}
