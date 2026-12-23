namespace HappyMix.Application.Abstractions.Inventory;

/// <summary>A 3D viewer of CS2 items that a page can show in a frame.</summary>
public interface ISkinViewer
{
    /// <summary>The address of an item's frame, from its Steam certificate; null when the viewer isn't set up.</summary>
    string? Url(string certificate);
}
