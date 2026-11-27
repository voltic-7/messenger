#pragma once

#include <crow.h>
#include "logger/crow_log_adapter.h"

namespace transport {
    using AppType = crow::App<logging::HttpAccessLogger>;
}
