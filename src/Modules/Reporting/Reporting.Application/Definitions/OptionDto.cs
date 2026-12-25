using System.Text.Json.Serialization;
using BuildingBlocks.Application.Localization;
using BuildingBlocks.Application.Abstractions;
using BuildingBlocks.Domain;
using Reporting.Application.Abstractions;
using Reporting.Application.Abstractions.Repositories;
using Reporting.Domain.Definitions;

namespace Reporting.Application.Definitions;

public sealed record OptionDto(string Key, [property: JsonConverter(typeof(TranslatedTextConverter))] string Name);
