using System.Globalization;
using System.Text;
using System.Text.Encodings.Web;
using HappyMix.Bot.Services;

namespace HappyMix.Bot.Preview;

/// <summary>The preview's start page: sign in as a sample member, and read what HappyMix would have posted. For developers, so in English only.</summary>
internal static class PreviewPage
{
    private const string Style = """
        body { display: block; } main { max-width: 60rem; margin: 1rem auto; display: grid; gap: 1rem; }
        h2 { margin: 0; font-size: 1.125rem; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
        .people { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0.5rem; }
        .button { display: block; width: 100%; min-height: 2.75rem; padding: 0.625rem 0.75rem; border: 1px solid var(--border-strong); border-radius: 4px;
          background: var(--surface); color: var(--text); font: inherit; text-align: left; text-decoration: none; cursor: pointer; }
        .button:hover { background: var(--hover); border-color: var(--border-hover); }
        .button[aria-current] { border-color: var(--mint); background: var(--mint-tint); color: var(--mint); font-weight: 600; }
        li { padding: 0.75rem; border: 1px solid var(--border); border-radius: 6px; background: var(--sunken); white-space: pre-wrap; overflow-wrap: anywhere; }
        li small { color: var(--subtle); } li div { margin-top: 0.5rem; padding-left: 0.625rem; border-left: 3px solid var(--border-strong); }
        """;

    public static string Render(IReadOnlyList<PreviewOutbox.Message> messages, ulong? me, string? returnUrl, (string Name, string Value) token)
    {
        var people = new StringBuilder();
        foreach (var person in PreviewWorld.People)
            people.Append(CultureInfo.InvariantCulture, $"""
                <form method="post" action="/preview/signin"><input type="hidden" name="{Text(token.Name)}" value="{Text(token.Value)}"><input type="hidden" name="userId" value="{person.Id}"><input type="hidden" name="returnUrl" value="{Text(returnUrl)}">
                <button class="button"{(person.Id == me ? " aria-current=\"true\"" : "")}>{Text(person.Name)}{(person.Admin ? " · admin" : "")}{(person.Voice is not null ? " · in voice" : "")}</button></form>
                """);
        var posts = new StringBuilder();
        foreach (var message in messages)
        {
            posts.Append(CultureInfo.InvariantCulture, $"<li><b>{Text(message.Where)}{(message.Edited ? " (edited)" : "")}</b> <small>{message.At.ToLocalTime():HH:mm:ss}</small>");
            if (message.Content is { Length: > 0 } content)
                posts.Append('\n').Append(Text(PreviewOutbox.Readable(content)));
            foreach (var (title, description) in message.Embeds)
                posts.Append("<div><b>").Append(Text(title)).Append("</b>").Append(description is null ? "" : "\n" + Text(PreviewOutbox.Readable(description))).Append("</div>");
            posts.Append("</li>");
        }
        return $"""
            <!doctype html>
            <html lang="en" data-theme="dark">
            <head>
            <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HappyMix preview</title>
            <link rel="icon" type="image/svg+xml" href="/happymix.svg?v={LiveHub.Version}"><link rel="stylesheet" href="/css/login.css?v={LiveHub.Version}">
            <style>{Style}</style>
            </head>
            <body>
            <main>
            <div><h1>Local preview</h1><p class="lead">A pretend Discord server with sample data. Nothing here reaches Discord or production.</p></div>
            {(me is null ? "" : "<a class=\"button\" href=\"/app\">Open the dashboard</a>")}
            <section class="card"><div><h2>Sign in as</h2><p class="lead">Administrators see the admin pages; pick a regular member to check what everyone else sees.</p></div>
            <div class="people">{people}</div></section>
            <section class="card"><div><h2>What HappyMix posted ({messages.Count})</h2><p class="lead">Channel posts and DMs since the preview started, newest first. Reload to see new ones.</p></div>
            {(messages.Count == 0 ? "<p>Nothing yet.</p>" : $"<ul>{posts}</ul>")}</section>
            </main>
            </body>
            </html>
            """;
    }

    private static string Text(string? value) => HtmlEncoder.Default.Encode(value ?? "");
}
